import { describe, expect, it } from 'vitest';

import { perfilPorOmision } from '../../impresion/termico/perfil.ts';
import { ajustesDelRollo, salidaAlCerrar, tomarLaSalidaSola } from './salida-del-rollo.ts';

/**
 * DP-27 · CUÁNDO SALE EL CORTE EN EL ROLLO (D2, D3, D4 y D5), sin pantalla. Lo mismo, con la app
 * falsa y un navegador de verdad, en `pruebas/impresion/corte-al-cerrar.spec.ts`.
 */

const perfil = (corte: boolean) => {
  const base = perfilPorOmision(80, { conexion: 'spooler', nombre: 'POS-80' });
  return { ...base, imprime: { ...base.imprime, corte } };
};

describe('ajustesDelRollo: el interruptor y el ancho, como los guardó el negocio', () => {
  it('sin escribir, apagado (D2/D3): para el negocio de hoy nada cambia', () => {
    expect(ajustesDelRollo({}).encendido).toBe(false);
    expect(ajustesDelRollo(undefined).encendido).toBe(false);
  });

  it('sólo `true` lo enciende; un texto o un 1 no', () => {
    expect(ajustesDelRollo({ imprimir_corte_en_ticket: true }).encendido).toBe(true);
    expect(ajustesDelRollo({ imprimir_corte_en_ticket: 'true' }).encendido).toBe(false);
    expect(ajustesDelRollo({ imprimir_corte_en_ticket: 1 }).encendido).toBe(false);
  });

  it('el ancho es el del ticket (D4): 58 u 80, y 80 si no se entiende', () => {
    expect(ajustesDelRollo({ ancho_papel_ticket: 58 }).ancho).toBe(58);
    expect(ajustesDelRollo({ ancho_papel_ticket: '58' }).ancho).toBe(58);
    expect(ajustesDelRollo({ ancho_papel_ticket: 80 }).ancho).toBe(80);
    expect(ajustesDelRollo({}).ancho).toBe(80);
  });
});

describe('salidaAlCerrar (D5)', () => {
  it('sin la app: nunca sale solo; queda el botón', () => {
    expect(salidaAlCerrar(false, null)).toBe('con-boton');
    expect(salidaAlCerrar(false, perfil(true))).toBe('con-boton');
  });

  it('con la app y un aparato que imprime el corte: sale solo', () => {
    expect(salidaAlCerrar(true, perfil(true))).toBe('sale-solo');
  });

  it('con la app pero el aparato no imprime el corte, o sin impresora: el botón', () => {
    expect(salidaAlCerrar(true, perfil(false))).toBe('con-boton');
    expect(salidaAlCerrar(true, null)).toBe('con-boton');
  });

  it('mientras el aparato dice qué imprime, se espera (ni sale ni se decide «sin papel»)', () => {
    expect(salidaAlCerrar(true, undefined)).toBe('esperar');
  });
});

describe('tomarLaSalidaSola: una vez por corte', () => {
  it('la primera vez sí; la segunda, del mismo corte, no; otro corte, sí', () => {
    expect(tomarLaSalidaSola('sesion-a')).toBe(true);
    expect(tomarLaSalidaSola('sesion-a')).toBe(false);
    expect(tomarLaSalidaSola('sesion-b')).toBe(true);
  });
});
