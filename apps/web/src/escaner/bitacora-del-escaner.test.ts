import { describe, expect, it, vi } from 'vitest';

vi.mock('~/cliente/api', () => ({ invocarComando: vi.fn() }));

const {
  abrirBitacora,
  anotarFallo,
  anotarLectura,
  anotarManual,
  anotarMotor,
  cerrarBitacora,
  esPantallaConEscaner,
  falloDeLaCamara,
  reporteDe,
} = await import('./bitacora-del-escaner.ts');

const nueva = () => abrirBitacora('mesero', 1_000, 'id-1');

describe('DP-32 · la bitácora del escáner', () => {
  it('leer el QR de una mesa es «leyó», con su motor y su duración', () => {
    const b = nueva();
    anotarMotor(b, 'native');
    anotarLectura(b, undefined);
    expect(reporteDe(b, 5_200)).toEqual({
      pantalla: 'mesero',
      motor: 'nativo',
      resultado: 'leyo',
      codigo: null,
      leidos: 1,
      rechazados: 0,
      manual: false,
      duracionMs: 4_200,
    });
  });

  it('un código que la pantalla contesta con `false` es rechazado, no leído', () => {
    const b = nueva();
    anotarMotor(b, 'zxing');
    anotarLectura(b, false);
    anotarLectura(b, false);
    const r = reporteDe(b, 2_000);
    expect(r).toMatchObject({ resultado: 'cancelado', leidos: 0, rechazados: 2, motor: 'zxing' });
  });

  it('una promesa o cualquier otra respuesta cuenta como leído (el cobro no decide en ese instante)', () => {
    const b = nueva();
    anotarLectura(b, Promise.resolve());
    anotarLectura(b, 0);
    expect(b.leidos).toBe(2);
  });

  it('el fallo de la cámara manda, aunque luego se tecleara a mano', () => {
    const b = nueva();
    anotarMotor(b, 'native');
    anotarFallo(b, falloDeLaCamara({ name: 'NotAllowedError' }));
    anotarManual(b);
    anotarLectura(b, undefined);
    expect(reporteDe(b, 3_000)).toMatchObject({
      resultado: 'fallo',
      codigo: 'PERMISO_NEGADO',
      manual: true,
      leidos: 1,
    });
  });

  it('se queda con el PRIMER fallo', () => {
    const b = nueva();
    anotarFallo(b, 'CAMARA_OCUPADA');
    anotarFallo(b, 'DESCONOCIDO');
    expect(b.fallo).toBe('CAMARA_OCUPADA');
  });

  it('un navegador sin cámara es un fallo NO_SOPORTADO, no una cancelación', () => {
    const b = nueva();
    anotarMotor(b, 'none');
    expect(reporteDe(b, 1_500)).toMatchObject({
      motor: 'ninguno',
      resultado: 'fallo',
      codigo: 'NO_SOPORTADO',
    });
  });

  it('traduce los errores de getUserMedia', () => {
    expect(falloDeLaCamara({ name: 'NotAllowedError' })).toBe('PERMISO_NEGADO');
    expect(falloDeLaCamara({ name: 'SecurityError' })).toBe('PERMISO_NEGADO');
    expect(falloDeLaCamara({ name: 'NotFoundError' })).toBe('SIN_CAMARA');
    expect(falloDeLaCamara({ name: 'OverconstrainedError' })).toBe('SIN_CAMARA');
    expect(falloDeLaCamara({ name: 'NotReadableError' })).toBe('CAMARA_OCUPADA');
    expect(falloDeLaCamara(new TypeError('x'))).toBe('NO_SOPORTADO');
    expect(falloDeLaCamara(new Error('x'))).toBe('DESCONOCIDO');
    expect(falloDeLaCamara(null)).toBe('DESCONOCIDO');
    expect(falloDeLaCamara('texto')).toBe('DESCONOCIDO');
  });

  it('se manda UNA vez, con la clave de la apertura, y nunca lleva lo leído', () => {
    const b = nueva();
    anotarLectura(b, undefined);
    const enviar = vi.fn();
    const primero = cerrarBitacora(b, 2_000, enviar);
    const segundo = cerrarBitacora(b, 3_000, enviar);
    expect(segundo).toBeNull();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledWith(primero, 'escaner:id-1');
    expect(Object.keys(primero ?? {}).sort()).toEqual([
      'codigo',
      'duracionMs',
      'leidos',
      'manual',
      'motor',
      'pantalla',
      'rechazados',
      'resultado',
    ]);
  });

  it('sin bitácora (pantalla que no registra) no pasa nada', () => {
    expect(() => {
      anotarMotor(null, 'native');
      anotarFallo(null, 'SIN_CAMARA');
      anotarLectura(null, undefined);
      anotarManual(null);
    }).not.toThrow();
    expect(cerrarBitacora(null, 1, vi.fn())).toBeNull();
  });

  it('sólo el mesero y el cobro registran', () => {
    expect(esPantallaConEscaner('mesero')).toBe(true);
    expect(esPantallaConEscaner('cobro')).toBe(true);
    expect(esPantallaConEscaner('productos')).toBe(false);
    expect(esPantallaConEscaner(null)).toBe(false);
  });

  it('la duración nunca es negativa ni pasa de un día', () => {
    const b = nueva();
    expect(reporteDe(b, 0).duracionMs).toBe(0);
    expect(reporteDe(b, 1_000 + 3 * 24 * 60 * 60 * 1000).duracionMs).toBe(24 * 60 * 60 * 1000);
  });
});
