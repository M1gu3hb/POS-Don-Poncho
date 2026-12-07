import { describe, expect, it } from 'vitest';

import { pieDeLaCopia } from './estilo.ts';

/**
 * DP-27 · EL PIE DE CADA COPIA, por documento. El corte no es del cliente: con 2 copias dice
 * «COPIA 1 DE 2» y «COPIA 2 DE 2» (el Cierre del día, igual). El ticket y la precuenta, igual
 * que antes (DP-20): «ORIGINAL — CLIENTE» y «COPIA — NEGOCIO». Con una copia, ningún pie.
 */
describe('pieDeLaCopia', () => {
  it('el corte y el cierre se numeran: «COPIA 1 DE 2», «COPIA 2 DE 2»', () => {
    for (const documento of ['corte', 'cierre'] as const) {
      expect(pieDeLaCopia(1, 2, documento)).toBe('COPIA 1 DE 2');
      expect(pieDeLaCopia(2, 2, documento)).toBe('COPIA 2 DE 2');
      expect(pieDeLaCopia(3, 3, documento)).toBe('COPIA 3 DE 3');
    }
  });

  it('el ticket y la precuenta, igual que antes', () => {
    for (const documento of ['ticket', 'precuenta'] as const) {
      expect(pieDeLaCopia(1, 2, documento)).toBe('ORIGINAL — CLIENTE');
      expect(pieDeLaCopia(2, 2, documento)).toBe('COPIA — NEGOCIO');
    }
    // Sin decir el documento, el de siempre: el ticket.
    expect(pieDeLaCopia(1, 2)).toBe('ORIGINAL — CLIENTE');
  });

  it('con una sola copia no hay pie, sea el documento que sea', () => {
    for (const documento of ['ticket', 'precuenta', 'corte', 'cierre'] as const) {
      expect(pieDeLaCopia(1, 1, documento)).toBeNull();
    }
  });
});
