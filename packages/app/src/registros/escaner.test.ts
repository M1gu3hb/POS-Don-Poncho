import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { entradaSesionDelEscaner, registrarSesionDelEscaner } = await import('./escaner.ts');

const base = {
  pantalla: 'mesero',
  motor: 'nativo',
  resultado: 'leyo',
  codigo: null,
  leidos: 1,
  rechazados: 0,
  manual: false,
  duracionMs: 4_200,
} as const;

const valida = (entrada: unknown): boolean => entradaSesionDelEscaner.safeParse(entrada).success;

describe('DP-32 · escaner.registrar_sesion · la entrada', () => {
  it('acepta una lectura del QR de una mesa', () => {
    expect(valida(base)).toBe(true);
  });

  it('un fallo exige su código, y sólo un fallo lo lleva', () => {
    expect(valida({ ...base, resultado: 'fallo', leidos: 0 })).toBe(false);
    expect(
      valida({ ...base, resultado: 'fallo', codigo: 'PERMISO_NEGADO', leidos: 0, manual: true }),
    ).toBe(true);
    expect(valida({ ...base, codigo: 'PERMISO_NEGADO' })).toBe(false);
    expect(valida({ ...base, resultado: 'fallo', codigo: 'SE_ME_OCURRIO', leidos: 0 })).toBe(false);
  });

  it('«leyó» exige un código aceptado y «cancelado» ninguno; el fallo admite lo tecleado a mano', () => {
    expect(valida({ ...base, leidos: 0 })).toBe(false);
    expect(valida({ ...base, resultado: 'cancelado', leidos: 0, rechazados: 3 })).toBe(true);
    expect(valida({ ...base, resultado: 'cancelado' })).toBe(false);
    expect(
      valida({ ...base, resultado: 'fallo', codigo: 'SIN_CAMARA', leidos: 2, manual: true }),
    ).toBe(true);
  });

  it('nunca acepta lo que se leyó: el QR de una mesa es la llave de su portal', () => {
    expect(valida({ ...base, codigoLeido: 'qr-de-la-mesa' })).toBe(false);
    expect(valida({ ...base, qr: 'abc' })).toBe(false);
  });

  it('el aparato y la persona no vienen de la pantalla', () => {
    expect(valida({ ...base, terminalId: crypto.randomUUID() })).toBe(false);
    expect(valida({ ...base, identidadId: crypto.randomUUID() })).toBe(false);
  });

  it('pantallas, motores, números negativos y duraciones absurdas se rechazan', () => {
    expect(valida({ ...base, pantalla: 'portal' })).toBe(false);
    expect(valida({ ...base, motor: 'webgl' })).toBe(false);
    expect(valida({ ...base, rechazados: -1 })).toBe(false);
    expect(valida({ ...base, leidos: 1.5 })).toBe(false);
    expect(valida({ ...base, duracionMs: 25 * 60 * 60 * 1000 })).toBe(false);
  });

  it('lo pueden mandar los puestos que abren el escáner, y escribe', () => {
    expect(registrarSesionDelEscaner.escribe).toBe(true);
    expect([...registrarSesionDelEscaner.roles].sort()).toEqual(
      ['administrador', 'cajero', 'dueno', 'gerente', 'mesero'].sort(),
    );
  });
});
