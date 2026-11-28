import { describe, expect, it } from 'vitest';

import {
  ajustesDelCorteIguales,
  ajustesDelCorteLeidos,
  comisionEnTexto,
  comisionTecleada,
  entradaDeLosAjustesDelCorte,
  esHoraDelDia,
} from './corte-de-la-caja-formulario.ts';

const HORA = '05:00';

/** DP-21 · Bloque 20 · «costos al cajero» y «comisión de la terminal» en la pantalla. */
describe('comisionEnTexto', () => {
  it('puntos base a porcentaje, sin ceros de más', () => {
    expect(comisionEnTexto(null)).toBe('');
    expect(comisionEnTexto(0)).toBe('0');
    expect(comisionEnTexto(360)).toBe('3.6');
    expect(comisionEnTexto(250)).toBe('2.5');
    expect(comisionEnTexto(305)).toBe('3.05');
    expect(comisionEnTexto(1_000)).toBe('10');
  });
});

describe('ajustesDelCorteLeidos', () => {
  it('sin nada guardado: el cajero no ve costos, no hay tasa y el día cambia a las 05:00', () => {
    expect(ajustesDelCorteLeidos(undefined)).toEqual({
      mostrarCostosACaja: false,
      comision: '',
      horaCambioDeDia: HORA,
    });
    expect(ajustesDelCorteLeidos({ comision_terminal_bp: 5_000 }).comision).toBe('');
  });

  it('lee lo guardado', () => {
    expect(
      ajustesDelCorteLeidos({
        mostrar_costos_a_caja: true,
        comision_terminal_bp: 360,
        hora_cambio_de_dia: '04:30',
      }),
    ).toEqual({ mostrarCostosACaja: true, comision: '3.6', horaCambioDeDia: '04:30' });
  });

  it('DP-26 · la hora que Postgres devuelve con segundos se entiende; la rara, no', () => {
    expect(ajustesDelCorteLeidos({ hora_cambio_de_dia: '06:00:00' }).horaCambioDeDia).toBe('06:00');
    expect(ajustesDelCorteLeidos({ hora_cambio_de_dia: '25:99' }).horaCambioDeDia).toBe(HORA);
    expect(ajustesDelCorteLeidos({ hora_cambio_de_dia: 5 }).horaCambioDeDia).toBe(HORA);
  });
});

describe('entradaDeLosAjustesDelCorte', () => {
  it('3.6 % viaja como 360 puntos base; vacío, sin tasa; con la hora del día', () => {
    expect(
      entradaDeLosAjustesDelCorte({
        mostrarCostosACaja: true,
        comision: '3.6',
        horaCambioDeDia: HORA,
      }),
    ).toEqual({
      ok: true,
      entrada: { mostrarCostosACaja: true, comisionTerminalBp: 360, horaCambioDeDia: HORA },
    });
    expect(
      entradaDeLosAjustesDelCorte({
        mostrarCostosACaja: false,
        comision: '',
        horaCambioDeDia: '03:00',
      }),
    ).toEqual({
      ok: true,
      entrada: { mostrarCostosACaja: false, comisionTerminalBp: null, horaCambioDeDia: '03:00' },
    });
    expect(
      entradaDeLosAjustesDelCorte({
        mostrarCostosACaja: false,
        comision: '10',
        horaCambioDeDia: HORA,
      }),
    ).toMatchObject({
      ok: true,
      entrada: { comisionTerminalBp: 1_000 },
    });
  });

  it('más de 10 %, o algo que no es un porcentaje, no se manda', () => {
    for (const mala of ['10.01', '11', '3.666', 'abc', '3,6,1']) {
      expect(
        entradaDeLosAjustesDelCorte({
          mostrarCostosACaja: false,
          comision: mala,
          horaCambioDeDia: HORA,
        }).ok,
        mala,
      ).toBe(false);
    }
  });

  it('DP-26 · una hora que no es HH:MM no se manda', () => {
    for (const mala of ['', '5:00', '24:00', '12:60', 'las 5']) {
      expect(
        entradaDeLosAjustesDelCorte({
          mostrarCostosACaja: false,
          comision: '',
          horaCambioDeDia: mala,
        }).ok,
        mala,
      ).toBe(false);
    }
  });
});

describe('esHoraDelDia', () => {
  it('reloj de 24 horas', () => {
    expect(esHoraDelDia('00:00')).toBe(true);
    expect(esHoraDelDia('05:00')).toBe(true);
    expect(esHoraDelDia('23:59')).toBe(true);
    expect(esHoraDelDia('24:00')).toBe(false);
  });
});

describe('comisionTecleada e igualdad', () => {
  it('sólo entra un porcentaje con hasta dos decimales', () => {
    expect(comisionTecleada('3,6')).toBe('3.6');
    expect(comisionTecleada('abc3.678')).toBe('3.67');
    expect(comisionTecleada('123')).toBe('12');
  });

  it('dos formularios son iguales si dicen lo mismo', () => {
    const a = { mostrarCostosACaja: true, comision: '3.6', horaCambioDeDia: HORA };
    expect(ajustesDelCorteIguales(a, { ...a })).toBe(true);
    expect(ajustesDelCorteIguales(a, { ...a, comision: '3.5' })).toBe(false);
    expect(ajustesDelCorteIguales(a, { ...a, mostrarCostosACaja: false })).toBe(false);
    expect(ajustesDelCorteIguales(a, { ...a, horaCambioDeDia: '06:00' })).toBe(false);
  });
});
