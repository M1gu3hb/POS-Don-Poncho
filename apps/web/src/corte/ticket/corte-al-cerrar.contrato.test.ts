import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DP-27 · LAS DOS PANTALLAS QUE CIERRAN LA CAJA MONTAN EL CORTE EN EL ROLLO.
 *
 * Qué hacen las piezas lo prueban `salida-del-rollo.test.ts` y, en un navegador con la app falsa,
 * `pruebas/impresion/corte-al-cerrar.spec.ts`. Aquí, que se monten DONDE deben: en Caja, el que sale
 * solo vive en la PÁGINA (fuera de todo diálogo: cerrar «Caja cerrada» no le quita el papel a un
 * trabajo a medias) y no depende del PDF; el botón vive DENTRO del diálogo de «Caja cerrada»; y los
 * dos reciben la sesión que se acaba de cerrar. En el cierre diario, los dos junto al PDF.
 *
 * Contrato de texto (el `.jsx` heredado no se importa en las pruebas), sobre el código SIN
 * comentarios (los comentarios nombran las piezas), validado por mutación.
 */

const RAIZ = process.cwd().endsWith('web') ? process.cwd() : join(process.cwd(), 'apps', 'web');
const sinComentarios = (fuente: string): string =>
  fuente
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s+/g, ' ');
const leer = (ruta: string): string => sinComentarios(readFileSync(join(RAIZ, ruta), 'utf8'));

/** Los tramos `<Dialog …>` … `</Dialog>` de la pantalla (no se anidan en Caja). */
function dialogos(fuente: string): readonly { readonly desde: number; readonly hasta: number }[] {
  const tramos: { desde: number; hasta: number }[] = [];
  let desde = fuente.indexOf('<Dialog ');
  while (desde !== -1) {
    const hasta = fuente.indexOf('</Dialog>', desde);
    expect(hasta, 'un <Dialog> sin cerrar').toBeGreaterThan(desde);
    expect(fuente.slice(desde + 1, hasta), 'un <Dialog> dentro de otro').not.toContain('<Dialog ');
    tramos.push({ desde, hasta });
    desde = fuente.indexOf('<Dialog ', hasta);
  }
  return tramos;
}

describe('Caja (heredado/pages/Caja.jsx)', () => {
  const caja = leer('heredado/pages/Caja.jsx');

  it('el corte que sale solo se monta en la página, fuera de todo diálogo y sin esperar al PDF', () => {
    const montaje =
      /\{\s*corteCerrado\?\.id\s*&&\s*\(?\s*<CorteEnElRolloAlCerrar\s+key=\{corteCerrado\.id\}\s+sesionCajaId=\{corteCerrado\.id\}\s*\/>/.exec(
        caja,
      );
    expect(montaje, 'el montaje de <CorteEnElRolloAlCerrar>').not.toBeNull();
    const donde = montaje?.index ?? -1;
    for (const { desde, hasta } of dialogos(caja)) {
      expect(donde < desde || donde > hasta, 'dentro de un <Dialog>').toBe(true);
    }
    expect(caja.match(/<CorteEnElRolloAlCerrar\b/g)).toHaveLength(1);
  });

  it('el botón vive en el diálogo de «Caja cerrada», con el corte que se acaba de cerrar', () => {
    const inicio = caja.indexOf('<Dialog open={showCierreExito}');
    expect(inicio).toBeGreaterThan(-1);
    const dialogo = caja.slice(inicio, caja.indexOf('</Dialog>', inicio));
    expect(dialogo).toMatch(/<CorteEnElRollo\s+sesionCajaId=\{corteCerrado\?\.id\}\s*\/>/);
    expect(caja.match(/<CorteEnElRollo\b/g)).toHaveLength(1);
  });

  it('`corteCerrado.id` es la sesión de caja que se cerró (la que lee la hoja del corte)', () => {
    expect(caja).toMatch(/const corteId = cajaAbierta\.id;/);
    expect(caja).toMatch(/const corteFinal = \{ \.\.\.data, id: corteId,/);
    expect(caja).toMatch(/setCorteCerrado\(corteFinal\);/);
  });
});

describe('Cierre diario (src/restaurante/CierreDiario.tsx)', () => {
  it('ya cerrada, junto al PDF: el que sale solo y el botón, con la misma sesión', () => {
    const cierre = leer('src/restaurante/CierreDiario.tsx');
    const inicio = cierre.indexOf('if (corte !== null) {');
    expect(inicio).toBeGreaterThan(-1);
    const cerrada = cierre.slice(inicio, cierre.indexOf(' ); } ', inicio));
    expect(cerrada).toMatch(/<CorteEnPdf\s+sesionCajaId=\{corte\.sesionCajaId\}/);
    expect(cerrada).toMatch(/<CorteEnElRolloAlCerrar\s+sesionCajaId=\{corte\.sesionCajaId\}\s*\/>/);
    expect(cerrada).toMatch(/<CorteEnElRollo\s+sesionCajaId=\{corte\.sesionCajaId\}\s*\/>/);
  });
});
