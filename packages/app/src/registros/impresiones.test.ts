import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { entradaResultadoDeImpresion } = await import('./impresiones.ts');

const base = {
  documento: 'ticket',
  camino: 'app',
  resultado: 'salio',
  codigo: null,
  titulo: 'Ticket-12',
} as const;

describe('DP-29 · impresion.registrar_resultado · la entrada', () => {
  it('acepta una salida por la app', () => {
    expect(entradaResultadoDeImpresion.safeParse(base).success).toBe(true);
  });

  it('un fallo exige su código, y sólo un fallo lo lleva', () => {
    expect(entradaResultadoDeImpresion.safeParse({ ...base, resultado: 'fallo' }).success).toBe(
      false,
    );
    expect(
      entradaResultadoDeImpresion.safeParse({ ...base, resultado: 'fallo', codigo: 'SIN_PAPEL' })
        .success,
    ).toBe(true);
    expect(entradaResultadoDeImpresion.safeParse({ ...base, codigo: 'SIN_PAPEL' }).success).toBe(
      false,
    );
  });

  it('por el navegador sólo cabe «sin confirmar»', () => {
    expect(entradaResultadoDeImpresion.safeParse({ ...base, camino: 'navegador' }).success).toBe(
      false,
    );
    expect(
      entradaResultadoDeImpresion.safeParse({
        ...base,
        camino: 'navegador',
        resultado: 'sin_confirmar',
      }).success,
    ).toBe(true);
  });

  it('el aparato y la persona no vienen de la pantalla', () => {
    expect(
      entradaResultadoDeImpresion.safeParse({ ...base, terminalId: crypto.randomUUID() }).success,
    ).toBe(false);
  });

  it('no acepta documentos que no salen al rollo', () => {
    expect(entradaResultadoDeImpresion.safeParse({ ...base, documento: 'comanda' }).success).toBe(
      false,
    );
  });
});
