import { writeFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { emular } from '../../apps/web/src/impresion/termico/emulador.ts';
import {
  puntosDistintos,
  puntosNegros,
  type MapaDeBits,
} from '../../apps/web/src/impresion/termico/mapa.ts';
import { deBase64 } from '../../apps/web/src/impresion/termico/trabajo.ts';
import { leerArnes } from './empaquetar.ts';

/**
 * DP-27 · EL CORTE DE CAJA EN EL ROLLO, con un navegador de verdad y sin hardware.
 *
 * El corte corto se dibuja como en producción (HTML → 1 bit → ESC/POS) y los bytes se leen de vuelta
 * con la impresora falsa: el papel es el dibujo, punto por punto, en 58 y 80 mm. Además: ningún
 * renglón se parte en dos ni se sale del papel; el día normal de Don Poncho (50 ventas y 30
 * productos) cabe en 55 cm de rollo a 80 mm; 300 ventas siguen siendo imprimibles; y con dos copias
 * cada una dice «COPIA n DE 2».
 */

interface MapaEnviado {
  readonly ancho: number;
  readonly alto: number;
  readonly base64: string;
}

interface Caso {
  readonly papelMm: 58 | 80;
  readonly ventas?: number;
  readonly productos?: number;
  readonly copias?: number;
  readonly sinConteo?: boolean;
  readonly conAlertas?: boolean;
  readonly nombresLargos?: boolean;
}

interface Montado {
  readonly ancho: number;
  readonly alto: number;
  readonly documento: string | null;
  readonly texto: string;
  readonly renglones: number;
  readonly enDos: readonly string[];
  readonly fuera: readonly string[];
  readonly recortadas: readonly string[];
}

interface Impreso {
  readonly base64: string;
  readonly puntos: number;
  readonly lineasAntesDelCorte: number;
  readonly avisos: readonly string[];
  readonly pies: readonly string[];
  readonly mapas: readonly MapaEnviado[];
}

interface Arnes {
  montarElCorte(caso: Caso): Montado;
  imprimirElCorte(caso: Caso): Promise<Impreso>;
  ponerElPapel(papel: MapaEnviado): void;
}

/** El interlineado de fábrica: lo que avanza cada línea antes del corte. */
const PUNTOS_POR_LINEA = 30;
/** 8 puntos por milímetro: 55 cm de rollo. */
const CINCUENTA_Y_CINCO_CM = 4_400;
/** El tope de `rasterizar.ts`: más alto no se dibuja. */
const ALTO_MAXIMO = 30_000;

const guion = leerArnes();
const arnes = (page: Page) => ({
  montar: (caso: Caso) =>
    page.evaluate((c) => (window as unknown as { arnes: Arnes }).arnes.montarElCorte(c), caso),
  imprimir: (caso: Caso) =>
    page.evaluate((c) => (window as unknown as { arnes: Arnes }).arnes.imprimirElCorte(c), caso),
});

async function abrir(page: Page) {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.setContent('<!doctype html><html lang="es"><body style="margin:0"></body></html>');
  await page.addScriptTag({ content: guion });
  return arnes(page);
}

const mapaDe = (m: MapaEnviado | undefined): MapaDeBits => ({
  ancho: m?.ancho ?? 0,
  alto: m?.alto ?? 0,
  puntos: deBase64(m?.base64 ?? ''),
});
const recorte = (mapa: MapaDeBits, desde: number, alto: number): MapaDeBits => ({
  ancho: mapa.ancho,
  alto,
  puntos: mapa.puntos.slice(desde * mapa.ancho, (desde + alto) * mapa.ancho),
});

const CASOS: readonly { readonly nombre: string; readonly caso: Caso }[] = [
  { nombre: '80 mm, el domingo de Don Poncho', caso: { papelMm: 80 } },
  { nombre: '58 mm, el domingo de Don Poncho', caso: { papelMm: 58 } },
  {
    nombre: '80 mm sin conteo y con alertas',
    caso: { papelMm: 80, sinConteo: true, conAlertas: true },
  },
  {
    nombre: '58 mm sin conteo y con alertas',
    caso: { papelMm: 58, sinConteo: true, conAlertas: true },
  },
];

for (const { nombre, caso } of CASOS) {
  test(`${nombre}: los bytes ESC/POS devuelven el corte dibujado, punto por punto`, async ({
    page,
  }) => {
    const a = await abrir(page);
    const montado = await a.montar(caso);
    expect(montado.documento).toBe('corte');
    const impreso = await a.imprimir(caso);
    expect(impreso.avisos).toEqual([]);
    expect(impreso.puntos).toBe(caso.papelMm === 58 ? 384 : 576);

    const dibujado = mapaDe(impreso.mapas[0]);
    expect(dibujado.ancho).toBe(impreso.puntos);
    expect(dibujado.alto).toBe(montado.alto);
    const tinta = puntosNegros(dibujado) / dibujado.puntos.length;
    expect(tinta).toBeGreaterThan(0.03);
    expect(tinta).toBeLessThan(0.5);

    const papel = emular(deBase64(impreso.base64), impreso.puntos);
    expect(papel.alto).toBe(dibujado.alto + impreso.lineasAntesDelCorte * PUNTOS_POR_LINEA);
    expect(puntosDistintos(recorte(papel, 0, dibujado.alto), dibujado)).toBe(0);
    expect(papel.cortes).toEqual([{ fila: papel.alto, parcial: true }]);
    // El corte no abre el cajón.
    expect(papel.pulsos).toEqual([]);
  });

  test(`${nombre}: cada renglón en UNA línea, dentro del papel, sin que la letra corte nada`, async ({
    page,
  }) => {
    const montado = await (await abrir(page)).montar(caso);
    expect(montado.renglones).toBeGreaterThan(20);
    expect(montado.enDos).toEqual([]);
    expect(montado.fuera).toEqual([]);
    // Los recortes los hace el modelo con «…»; si la letra tuviera que cortar, las medidas están mal.
    expect(montado.recortadas).toEqual([]);
    if (caso.sinConteo === true) expect(montado.texto).toContain('SIN CONTEO DE EFECTIVO');
  });
}

test('nombres largos con acentos y ñ, en 58 y 80 mm: nada se parte ni se sale', async ({
  page,
}) => {
  const a = await abrir(page);
  for (const papelMm of [58, 80] as const) {
    const montado = await a.montar({ papelMm, ventas: 12, productos: 8, nombresLargos: true });
    expect(montado.enDos, `${String(papelMm)} mm`).toEqual([]);
    expect(montado.fuera, `${String(papelMm)} mm`).toEqual([]);
    expect(montado.texto).toContain('…');
  }
});

test('un día normal (50 ventas, 30 productos) a 80 mm cabe en 55 cm de rollo', async ({ page }) => {
  const a = await abrir(page);
  const caso: Caso = { papelMm: 80, ventas: 50, productos: 30 };
  const montado = await a.montar(caso);
  test.info().annotations.push({
    type: 'largo del papel',
    description: `${String(montado.alto)} puntos = ${(montado.alto / 80).toFixed(1)} cm`,
  });
  expect(montado.alto).toBeLessThanOrEqual(CINCUENTA_Y_CINCO_CM);
  const impreso = await a.imprimir(caso);
  expect(impreso.avisos).toEqual([]);
  expect(mapaDe(impreso.mapas[0]).alto).toBe(montado.alto);
});

test('300 ventas: más largo, pero todavía se puede imprimir (por debajo del tope de alto)', async ({
  page,
}) => {
  const a = await abrir(page);
  const caso: Caso = { papelMm: 80, ventas: 300, productos: 30 };
  const montado = await a.montar(caso);
  test.info().annotations.push({
    type: 'largo del papel',
    description: `${String(montado.alto)} puntos = ${(montado.alto / 80).toFixed(1)} cm`,
  });
  expect(montado.alto).toBeLessThan(ALTO_MAXIMO);
  const impreso = await a.imprimir(caso);
  expect(mapaDe(impreso.mapas[0]).alto).toBe(montado.alto);
});

test('dos copias: cada una con su corte y su pie, «COPIA 1 DE 2» y «COPIA 2 DE 2»', async ({
  page,
}) => {
  const a = await abrir(page);
  const caso: Caso = { papelMm: 80, copias: 2 };
  const montado = await a.montar(caso);
  const impreso = await a.imprimir(caso);
  expect(impreso.pies).toEqual(['COPIA 1 DE 2', 'COPIA 2 DE 2']);
  const [primera, segunda] = impreso.mapas.map(mapaDe);
  expect(primera?.alto).toBeGreaterThan(montado.alto);
  expect(segunda?.alto).toBe(primera?.alto);
  expect(
    primera !== undefined && segunda !== undefined ? puntosDistintos(primera, segunda) : 0,
  ).toBeGreaterThan(0);
  expect(emular(deBase64(impreso.base64), 576).cortes).toHaveLength(2);
});

for (const papelMm of [80, 58] as const) {
  test(`para verlo: el corte de ${String(papelMm)} mm, en pantalla y en papel`, async ({
    page,
  }, info) => {
    const a = await abrir(page);
    const caso: Caso = { papelMm, conAlertas: true };
    await a.montar(caso);
    const impreso = await a.imprimir(caso);
    const papel = emular(deBase64(impreso.base64), impreso.puntos);
    await page.evaluate(
      (p) => {
        (window as unknown as { arnes: Arnes }).arnes.ponerElPapel(p);
      },
      {
        ancho: papel.ancho,
        alto: papel.alto,
        base64: Buffer.from(papel.puntos).toString('base64'),
      },
    );
    const imagen = await page.screenshot({ fullPage: true });
    await info.attach(`corte-${String(papelMm)}mm.png`, { body: imagen, contentType: 'image/png' });
    const destino = process.env['MORPHIQPOS_CORTE_EN_EL_ROLLO'];
    if (destino !== undefined && destino !== '') {
      writeFileSync(destino.replace('{mm}', String(papelMm)), imagen);
    }
    expect(imagen.length).toBeGreaterThan(10_000);
  });
}
