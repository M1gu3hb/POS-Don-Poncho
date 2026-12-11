import { describe, expect, it } from 'vitest';

import { debeAvisarElCorte, horaDelAviso, horaEnPalabras } from './aviso-del-corte-del-dia.ts';

/** Instantes en CDMX (UTC−6 en diciembre). */
const cdmx = (local: string) => new Date(`${local}-06:00`);

const base = {
  pendienteDeOtroDia: false,
  hora: '17:00',
  zona: 'America/Mexico_City',
};

describe('DP-31 · el aviso del corte de hoy', () => {
  it('con la caja de hoy abierta, avisa desde la hora configurada y no antes', () => {
    const abiertaEn = cdmx('2026-12-12T09:30:00');
    expect(debeAvisarElCorte({ ...base, abiertaEn, ahora: cdmx('2026-12-12T16:59:00') })).toBe(
      false,
    );
    expect(debeAvisarElCorte({ ...base, abiertaEn, ahora: cdmx('2026-12-12T17:00:00') })).toBe(
      true,
    );
    expect(debeAvisarElCorte({ ...base, abiertaEn, ahora: cdmx('2026-12-12T22:10:00') })).toBe(
      true,
    );
  });

  it('pasada la medianoche, antes del cambio de día, la caja sigue siendo de hoy: avisa', () => {
    const abiertaEn = cdmx('2026-12-12T09:30:00');
    expect(debeAvisarElCorte({ ...base, abiertaEn, ahora: cdmx('2026-12-13T01:30:00') })).toBe(
      true,
    );
  });

  it('sin caja abierta, o con la caja de otro día (de eso avisa DP-26), no avisa', () => {
    const ahora = cdmx('2026-12-12T18:00:00');
    expect(debeAvisarElCorte({ ...base, abiertaEn: null, ahora })).toBe(false);
    expect(
      debeAvisarElCorte({
        ...base,
        abiertaEn: cdmx('2026-12-06T11:14:00'),
        ahora,
      }),
    ).toBe(false);
    expect(
      debeAvisarElCorte({
        ...base,
        pendienteDeOtroDia: true,
        abiertaEn: cdmx('2026-12-12T09:00:00'),
        ahora,
      }),
    ).toBe(false);
  });

  it('respeta la hora de la configuración y cae a las 17:00 si viene rota', () => {
    expect(horaDelAviso({ aviso_corte_hora: '18:30' })).toBe('18:30');
    expect(horaDelAviso({ aviso_corte_hora: '25:00' })).toBe('17:00');
    expect(horaDelAviso(null)).toBe('17:00');
    const abiertaEn = cdmx('2026-12-12T09:30:00');
    expect(
      debeAvisarElCorte({ ...base, hora: '18:30', abiertaEn, ahora: cdmx('2026-12-12T18:00:00') }),
    ).toBe(false);
  });

  it('dice la hora como la gente', () => {
    expect(horaEnPalabras('17:00')).toBe('5:00 pm');
    expect(horaEnPalabras('12:15')).toBe('12:15 pm');
    expect(horaEnPalabras('00:05')).toBe('12:05 am');
  });
});
