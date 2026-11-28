import { describe, expect, it } from 'vitest';

import {
  avisoDeCajaPendiente,
  cajaPendienteDeCorte,
  diaDeTrabajo,
  diaEnPalabras,
  esHoraCambioDeDia,
  horaCambioDeDia,
  zonaUsable,
} from './dia-de-trabajo.ts';

/** Una hora de la Ciudad de México (UTC−6 todo el año desde 2022). */
const cdmx = (local: string): Date => new Date(`${local}-06:00`);

describe('DP-26 · el día de trabajo empieza a las 05:00 de la Ciudad de México', () => {
  it('04:59 todavía es el día anterior; 05:00 ya es el día', () => {
    expect(diaDeTrabajo(cdmx('2026-11-28T04:59:00'))).toBe('2026-11-27');
    expect(diaDeTrabajo(cdmx('2026-11-28T05:00:00'))).toBe('2026-11-28');
    expect(diaDeTrabajo(cdmx('2026-11-28T04:59:59.999'))).toBe('2026-11-27');
  });

  it('la medianoche no cambia el día: cerrar a la 01:30 sigue siendo «hoy»', () => {
    expect(diaDeTrabajo(cdmx('2026-11-28T00:00:00'))).toBe('2026-11-27');
    expect(diaDeTrabajo(cdmx('2026-11-27T23:59:00'))).toBe('2026-11-27');
    // La caja que abrió el viernes a las 10:00 y cobra a la 01:30 del sábado: NO está pendiente.
    expect(cajaPendienteDeCorte(cdmx('2026-11-27T10:00:00'), cdmx('2026-11-28T01:30:00'))).toBe(
      false,
    );
    // A las 05:00 del sábado sí.
    expect(cajaPendienteDeCorte(cdmx('2026-11-27T10:00:00'), cdmx('2026-11-28T05:00:00'))).toBe(
      true,
    );
  });

  it('varios días después: la del domingo 22-11, el sábado 28-11, está pendiente', () => {
    const domingo = new Date('2026-11-22T16:07:33.552Z'); // 10:07 en la CDMX
    expect(diaDeTrabajo(domingo)).toBe('2026-11-22');
    expect(cajaPendienteDeCorte(domingo, new Date('2026-11-28T16:50:00Z'))).toBe(true);
    // Y la de hoy, abierta a las 09:27, no.
    expect(
      cajaPendienteDeCorte(new Date('2026-11-28T15:27:22Z'), new Date('2026-11-28T23:00:00Z')),
    ).toBe(false);
  });

  it('cruza meses y años', () => {
    expect(diaDeTrabajo(cdmx('2026-12-01T03:00:00'))).toBe('2026-11-30');
    expect(diaDeTrabajo(cdmx('2027-01-01T04:00:00'))).toBe('2026-12-31');
  });

  it('la hora de cambio es configurable, y una rota cae en las 05:00', () => {
    expect(diaDeTrabajo(cdmx('2026-11-28T02:30:00'), { horaCambio: '02:00' })).toBe('2026-11-28');
    expect(diaDeTrabajo(cdmx('2026-11-28T00:30:00'), { horaCambio: '00:00' })).toBe('2026-11-28');
    expect(horaCambioDeDia('25:00')).toBe('05:00');
    expect(horaCambioDeDia(undefined)).toBe('05:00');
    expect(horaCambioDeDia(' 06:30 ')).toBe('06:30');
    expect(esHoraCambioDeDia('06:30')).toBe(true);
    expect(esHoraCambioDeDia('6:30')).toBe(false);
  });

  it('el aviso lo dice con palabras', () => {
    expect(diaEnPalabras('2026-11-22')).toBe('domingo 22-11');
    expect(avisoDeCajaPendiente('Caja 1', '2026-11-22')).toBe(
      'La Caja 1 sigue abierta desde el domingo 22-11. Haz su corte antes de cobrar.',
    );
  });

  it('una zona que Intl no entiende cae en la del negocio en vez de romper el cobro y el corte', () => {
    expect(zonaUsable('America/Tijuana')).toBe('America/Tijuana');
    expect(zonaUsable('Zona/Inexistente')).toBe('America/Mexico_City');
    expect(zonaUsable('')).toBe('America/Mexico_City');
    expect(zonaUsable(null)).toBe('America/Mexico_City');
    expect(() => diaDeTrabajo(new Date(), { zona: 'Zona/Inexistente' })).not.toThrow();
  });
});
