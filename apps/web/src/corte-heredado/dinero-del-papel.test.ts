import { describe, expect, it } from 'vitest';

import { corteSinConteo, dineroODato, efectivoEsperadoDelCorte } from './diferencia-del-corte';

const pesos = (v: number): string => `$${v.toFixed(2)}`;

describe('DP-14.6 · el PDF del corte no inventa ceros', () => {
  it('sin dato dice el guion, no «$0.00»', () => {
    expect(dineroODato(null, pesos)).toBe('—');
    expect(dineroODato(undefined, pesos)).toBe('—');
    expect(dineroODato(Number.NaN, pesos)).toBe('—');
  });

  it('un cero de verdad sí se escribe', () => {
    expect(dineroODato(0, pesos)).toBe('$0.00');
    expect(dineroODato(12.5, pesos)).toBe('$12.50');
  });

  it('el efectivo esperado: el que trae el corte, o contado menos diferencia, o nada', () => {
    expect(efectivoEsperadoDelCorte({ efectivo_esperado: 1500 })).toBe(1500);
    expect(efectivoEsperadoDelCorte({ efectivo_contado: 1480, diferencia_al_cerrar: -20 })).toBe(
      1500,
    );
    expect(efectivoEsperadoDelCorte({ efectivo_contado: 1480 })).toBeNull();
    expect(efectivoEsperadoDelCorte(null)).toBeNull();
  });

  it('DP-26 · el esperado que guardó el cierre va antes que deducirlo (el corte sin conteo)', () => {
    // El CC-103 de Don Poncho: cerrado sin conteo, contado 0 (la base lo exige), sin diferencia.
    const cc103 = {
      estado: 'cerrado',
      efectivo_contado: 0,
      esperado_al_cerrar: 23776.5,
      diferencia_al_cerrar: null,
    };
    expect(efectivoEsperadoDelCorte(cc103)).toBe(23776.5);
    expect(corteSinConteo(cc103)).toBe(true);
    // Uno contado normal no es «sin conteo», aunque cuadre en cero.
    expect(
      corteSinConteo({
        estado: 'cerrado',
        efectivo_contado: 1500,
        esperado_al_cerrar: 1500,
        diferencia_al_cerrar: 0,
      }),
    ).toBe(false);
    // Uno de antes de la migración 100 (sin esperado ni diferencia) tampoco.
    expect(corteSinConteo({ estado: 'cerrado', efectivo_contado: 1500 })).toBe(false);
    // Una caja abierta no es un corte.
    expect(corteSinConteo({ estado: 'abierto', esperado_al_cerrar: 10 })).toBe(false);
    expect(corteSinConteo(null)).toBe(false);
  });
});
