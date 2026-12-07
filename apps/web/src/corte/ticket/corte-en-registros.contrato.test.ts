import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DP-27 · REGISTROS → CORTES: «IMPRIMIR EN TICKET» EN CADA CIERRE (D6).
 *
 * Qué hace el botón con `leerLaHoja="al-pulsar"` (no lee nada al pintar la lista; lee la hoja de ESE
 * corte al pulsar; nunca imprime solo) lo prueba `pruebas/impresion/corte-en-registros.spec.ts` con
 * la app falsa. Aquí, que `CorteRow` lo monte así: sólo en un cierre del día ya cerrado, con la
 * sesión de esa fila, y que Registros no monte nunca el que sale solo.
 *
 * Contrato de texto (el `.jsx` heredado no se importa en las pruebas), sobre el código SIN
 * comentarios, atado a cada atributo y no a su orden; validado por mutación.
 */

const RAIZ = process.cwd().endsWith('web') ? process.cwd() : join(process.cwd(), 'apps', 'web');
const REGISTROS = readFileSync(join(RAIZ, 'heredado/pages/Registros.jsx'), 'utf8')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/\s+/g, ' ');

/** El cuerpo de `CorteRow`, hasta la siguiente función del archivo. */
function corteRow(): string {
  const inicio = REGISTROS.indexOf('function CorteRow(');
  expect(inicio).toBeGreaterThan(-1);
  const fin = REGISTROS.indexOf(' function ', inicio + 1);
  return REGISTROS.slice(inicio, fin === -1 ? undefined : fin);
}

describe('Registros → Cortes', () => {
  it('cada cierre trae su «Imprimir en ticket», que lee la hoja de ESA sesión al pulsar', () => {
    const fila = corteRow();
    const etiqueta = /<CorteEnElRollo\b([^>]*?)\/>/.exec(fila);
    expect(etiqueta, '<CorteEnElRollo> en CorteRow').not.toBeNull();
    const atributos = etiqueta?.[1] ?? '';
    expect(atributos).toMatch(/\bsesionCajaId=\{corte\.id\}/);
    expect(atributos).toMatch(/\btexto="Imprimir en ticket"/);
    expect(atributos).toMatch(/\bleerLaHoja="al-pulsar"/);
  });

  it('sólo en un cierre del día ya cerrado', () => {
    const fila = corteRow();
    const donde = fila.indexOf('<CorteEnElRollo');
    const guarda = /\{\s*([^{}]*?)&&\s*\(?\s*$/.exec(fila.slice(0, donde))?.[1] ?? '';
    expect(guarda).toMatch(/\besCierreDiario\b/);
    expect(guarda).toMatch(/corte\?\.estado === 'cerrado'/);
    expect(fila).toMatch(/const esCierreDiario = tipo === 'cierre_diario';/);
  });

  it('una sola vez en la pantalla, y nunca el que sale solo', () => {
    expect(REGISTROS.match(/<CorteEnElRollo\b/g)).toHaveLength(1);
    expect(REGISTROS).not.toContain('CorteEnElRolloAlCerrar');
  });
});
