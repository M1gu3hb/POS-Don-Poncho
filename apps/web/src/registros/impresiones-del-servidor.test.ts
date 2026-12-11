import { describe, expect, it } from 'vitest';

import {
  agrupar,
  cuentaDicha,
  nombreDelFallo,
  ticketsContraCuentas,
  type ImpresionesDelServidor,
  type RenglonDeImpresiones,
} from './impresiones-del-servidor.ts';

const r = (parcial: Partial<RenglonDeImpresiones>): RenglonDeImpresiones => ({
  aparato: 'Caja',
  documento: 'ticket',
  persona: 'Dueño',
  salieron: 0,
  fallaron: 0,
  sinConfirmar: 0,
  ultima: '2026-12-06T22:00:00.000Z',
  ...parcial,
});

describe('DP-30 · Impresiones en Registros', () => {
  const renglones = [
    r({ aparato: 'Caja', persona: 'Dueño', documento: 'ticket', salieron: 5, fallaron: 1 }),
    r({ aparato: 'Caja', persona: 'Luz', documento: 'ticket', salieron: 2 }),
    r({ aparato: 'Caja', persona: 'Dueño', documento: 'precuenta', salieron: 9 }),
    r({ aparato: 'Meseros', persona: 'Luz', documento: 'precuenta', sinConfirmar: 4 }),
    r({ aparato: null, persona: null, documento: 'corte', salieron: 1 }),
  ];

  it('por aparato suma a las personas y ordena por lo que más salió', () => {
    const grupos = agrupar(renglones, 'aparato');
    expect(grupos.map((g) => g.nombre)).toEqual(['Caja', 'Sin aparato', 'Meseros']);
    const caja = grupos[0];
    expect(caja?.documentos).toEqual([
      { documento: 'ticket', salieron: 7, fallaron: 1, sinConfirmar: 0 },
      { documento: 'precuenta', salieron: 9, fallaron: 0, sinConfirmar: 0 },
    ]);
    expect(caja?.total).toEqual({ salieron: 16, fallaron: 1, sinConfirmar: 0 });
  });

  it('por persona suma los aparatos', () => {
    const luz = agrupar(renglones, 'persona').find((g) => g.nombre === 'Luz');
    expect(luz?.total).toEqual({ salieron: 2, fallaron: 0, sinConfirmar: 4 });
    expect(agrupar(renglones, 'persona').some((g) => g.nombre === 'Sin nombre')).toBe(true);
  });

  it('dice la cuenta en palabras, sin ceros', () => {
    expect(cuentaDicha({ salieron: 1, fallaron: 0, sinConfirmar: 0 })).toBe('1 salió');
    expect(cuentaDicha({ salieron: 3, fallaron: 2, sinConfirmar: 1 })).toBe(
      '3 salieron · 2 fallaron · 1 sin confirmar',
    );
    expect(cuentaDicha({ salieron: 0, fallaron: 0, sinConfirmar: 0 })).toBe('Ninguna');
  });

  it('mide los tickets contra las cuentas cobradas', () => {
    const datos = (tickets: number, cuentas: number): ImpresionesDelServidor => ({
      desde: '2026-12-05',
      hasta: '2026-12-06',
      renglones: [],
      fallos: [],
      cuentasCobradas: cuentas,
      ticketsQueSalieron: tickets,
    });
    expect(ticketsContraCuentas(datos(12, 40))).toBe('Salió ticket en 12 de 40 cuentas cobradas.');
    expect(ticketsContraCuentas(datos(0, 0))).toBe('No hubo cuentas cobradas en este periodo.');
    expect(ticketsContraCuentas(datos(3, 1))).toBe('Salió ticket en 1 de 1 cuenta cobrada.');
  });

  it('el fallo se dice con palabras', () => {
    expect(nombreDelFallo('SIN_PAPEL')).toBe('Sin papel');
    expect(nombreDelFallo('OTRO')).toBe('OTRO');
  });
});
