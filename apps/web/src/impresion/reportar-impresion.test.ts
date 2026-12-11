import { describe, expect, it } from 'vitest';

import { resultadoDelFin, tituloDelReporte } from './reportar-impresion.ts';

describe('DP-29 · cómo acabó la impresión', () => {
  it('lo que la app entregó sin error cuenta como «salió», sea «impreso» o «enviado»', () => {
    expect(resultadoDelFin({ ok: true, estado: 'enviado' })).toEqual({
      resultado: 'salio',
      codigo: null,
    });
    expect(resultadoDelFin({ ok: true, estado: 'impreso' })).toEqual({
      resultado: 'salio',
      codigo: null,
    });
  });

  it('un fallo lleva el código de la app', () => {
    const fallo = { codigo: 'SIN_PAPEL', titulo: 'Sin papel', queHacer: '' };
    expect(resultadoDelFin({ ok: false, fallo })).toEqual({
      resultado: 'fallo',
      codigo: 'SIN_PAPEL',
    });
  });

  it('un código raro no viaja tal cual: se dice DESCONOCIDO', () => {
    const fallo = { codigo: 'algo raro!', titulo: 'x', queHacer: '' };
    expect(resultadoDelFin({ ok: false, fallo })?.codigo).toBe('DESCONOCIDO');
  });

  it('lo que se mandó al navegador no se reporta aquí (se reporta al abrir el diálogo)', () => {
    expect(resultadoDelFin({ ok: true, estado: 'navegador' })).toBeNull();
  });

  it('el título va limpio y no pasa de 80 letras', () => {
    expect(tituloDelReporte('  Ticket-12  ')).toBe('Ticket-12');
    expect(tituloDelReporte('   ')).toBe('Documento');
    expect(tituloDelReporte('x'.repeat(200))).toHaveLength(80);
  });
});
