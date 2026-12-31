import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DP-35 · NINGUNA PANTALLA TRAE SU PROPIO RELOJ PARA PREGUNTARLE AL SERVIDOR.
 *
 * Un `refetchInterval` suelto no descansa: pregunta igual con el restaurante cerrado, y Vercel lo
 * cobra. Lo que tenga que estar al día declara `meta: enVivo(…)` y lo lleva el pulso. Un reloj de
 * esta lista está aquí con su razón; uno nuevo hace fallar la prueba.
 */

const WEB = process.cwd().endsWith('web') ? process.cwd() : join(process.cwd(), 'apps', 'web');

const CON_RAZON: Readonly<Record<string, string>> = {
  'heredado/pages/PortalCliente.jsx': 'el teléfono del comensal: para solo si nadie lo toca',
  'src/portal/carrito-compartido/use-carrito-de-la-mesa.ts':
    'igual que el portal; quieto, cada 30 s',
  'src/impresion/CajonEnLaCaja.tsx': 'pregunta a la app del aparato, no al servidor',
  'src/telefono-de-cocina/TelefonoDeCocina.tsx': 'entra con su propio código, sin sesión',
};

function archivos(carpeta: string): readonly string[] {
  return readdirSync(join(WEB, carpeta), { recursive: true, encoding: 'utf8' })
    .filter((a) => /\.(jsx?|tsx?)$/.test(a) && !a.includes('.test.'))
    .map((a) => join(WEB, carpeta, a));
}

describe('los relojes que le preguntan al servidor', () => {
  it('son los del pulso, más los que tienen una razón escrita', () => {
    const sueltos = [...archivos('src'), ...archivos('heredado')]
      .filter((a) => /refetchInterval\w*\s*:/.test(readFileSync(a, 'utf8')))
      .map((a) => relative(WEB, a).split('\\').join('/'));
    expect(sueltos.sort()).toEqual(Object.keys(CON_RAZON).sort());
  });

  it('las pantallas de servicio van en el pulso', () => {
    for (const pagina of ['Caja', 'Cocina', 'Mesero'])
      expect(readFileSync(join(WEB, `heredado/pages/${pagina}.jsx`), 'utf8')).toMatch(
        /meta: enVivo\(/,
      );
  });
});
