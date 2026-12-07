import { expect, test, type Page } from '@playwright/test';

import { emular } from '../../apps/web/src/impresion/termico/emulador.ts';
import {
  perfilPorOmision,
  type PerfilDeImpresion,
} from '../../apps/web/src/impresion/termico/perfil.ts';
import { deBase64 } from '../../apps/web/src/impresion/termico/trabajo.ts';
import { instalarAppFalsa, type EstadoDeLaAppFalsa } from '../e2e/ayudantes/app-falsa.ts';
import { leerArnes } from './empaquetar.ts';

/**
 * DP-27 · REIMPRIMIR EL CORTE EN EL ROLLO DESDE REGISTROS → CORTES (D6), en un navegador de verdad:
 * la lista monta un «Imprimir en ticket» por cierre (como `CorteRow`), con la app falsa y un
 * «servidor» interceptado. Nada se lee al pintar la lista: la hoja de UN corte se lee al pulsar su
 * botón; la vista previa enseña el papel y «Imprimir» lo manda. Apagado, no hay botón.
 */

const guion = leerArnes();
const CORTES = ['s-101', 's-102', 's-103'] as const;
const ENCENDIDO = { imprimir_corte_en_ticket: true, ancho_papel_ticket: 80 };

interface Servidor {
  configuracion: Record<string, unknown>;
  hojaFalla: boolean;
  leidas: string[];
  /** La hoja del domingo, que da el arnés al cargarse; cada corte la contesta con su folio. */
  hoja: { sesion: Record<string, unknown> } | null;
}

interface Ventana {
  __appFalsa?: EstadoDeLaAppFalsa;
  __impresionesDelNavegador: number;
  arnes: {
    montarLosCortes(sesiones: readonly string[]): void;
    hojaDelDomingo(): { sesion: Record<string, unknown> };
  };
}

async function abrir(page: Page, servidor: Servidor, perfil: PerfilDeImpresion): Promise<void> {
  await page.addInitScript(instalarAppFalsa);
  await page.addInitScript((guardado) => {
    localStorage.setItem(
      'app-falsa:ajustes',
      JSON.stringify({ version: 1, perfil: guardado, modoLigero: null }),
    );
  }, perfil);
  await page.addInitScript(() => {
    const v = window as unknown as Ventana;
    v.__impresionesDelNavegador = 0;
    window.print = () => {
      v.__impresionesDelNavegador += 1;
    };
  });
  await page.route('**/api/datos/consultar', (ruta) =>
    ruta.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, datos: { filas: [servidor.configuracion] } }),
    }),
  );
  await page.route('**/api/caja/hoja-del-corte', (ruta) => {
    const { sesionCajaId } = JSON.parse(ruta.request().postData() ?? '{}') as {
      sesionCajaId: string;
    };
    servidor.leidas.push(sesionCajaId);
    if (servidor.hojaFalla) {
      return ruta.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          error: { codigo: 'ERROR_INTERNO', mensaje: 'Se cayó la red.' },
        }),
      });
    }
    const base = servidor.hoja ?? { sesion: {} };
    const numero = sesionCajaId.slice(2);
    const hoja = {
      ...base,
      sesion: { ...base.sesion, id: sesionCajaId, folio: numero, folioVisible: `CC-${numero}` },
    };
    return ruta.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, datos: hoja }),
    });
  });
  await page.route('http://arnes.prueba/', (ruta) =>
    ruta.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html lang="es"><body style="margin:0"></body></html>',
    }),
  );
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('http://arnes.prueba/');
  await page.addScriptTag({ content: guion });
  servidor.hoja = await page.evaluate(() => (window as unknown as Ventana).arnes.hojaDelDomingo());
  await page.evaluate((sesiones) => {
    (window as unknown as Ventana).arnes.montarLosCortes(sesiones);
  }, CORTES);
}

const trabajos = (page: Page) =>
  page.evaluate(() => (window as unknown as Ventana).__appFalsa?.trabajos ?? []);
const conElCorte = (corte: boolean): PerfilDeImpresion => {
  const perfil = perfilPorOmision(80, { conexion: 'spooler', nombre: 'POS-80' });
  return { ...perfil, imprime: { ...perfil.imprime, corte } };
};
const nuevo = (configuracion: Record<string, unknown>): Servidor => ({
  configuracion,
  hojaFalla: false,
  leidas: [],
  hoja: null,
});
const UN_RATO = 1_500;
const BOTON = { name: 'Imprimir en ticket' } as const;

test('encendido: un botón por cierre y ninguna hoja leída; al pulsar uno se lee ESA y se imprime', async ({
  page,
}) => {
  const servidor = nuevo(ENCENDIDO);
  await abrir(page, servidor, conElCorte(true));
  await expect(page.getByRole('button', BOTON)).toHaveCount(CORTES.length);
  await page.waitForTimeout(UN_RATO);
  expect(servidor.leidas).toEqual([]);
  // Pintar la lista no imprime nada, aunque el aparato imprima el corte al cerrar.
  expect(await trabajos(page)).toHaveLength(0);

  await page.getByRole('button', BOTON).nth(1).click();
  const vista = page.getByRole('dialog', { name: 'Corte CC-102 en el rollo' });
  await expect(vista).toBeVisible();
  expect(servidor.leidas).toEqual(['s-102']);
  await expect(vista.locator('[data-documento="corte"]')).toHaveCount(1);
  expect(await trabajos(page)).toHaveLength(0);

  await vista.getByRole('button', { name: 'Imprimir', exact: true }).click();
  await expect.poll(async () => (await trabajos(page)).length, { timeout: 30_000 }).toBe(1);
  const [trabajo] = await trabajos(page);
  expect(emular(deBase64(trabajo?.documento.base64 ?? ''), 576).cortes).toHaveLength(1);
});

test('apagado: no hay «Imprimir en ticket» en ninguna fila', async ({ page }) => {
  const servidor = nuevo({ ancho_papel_ticket: 80 });
  await abrir(page, servidor, conElCorte(true));
  await page.waitForTimeout(UN_RATO);
  await expect(page.getByRole('button', BOTON)).toHaveCount(0);
  expect(servidor.leidas).toEqual([]);
});

test('la hoja no se puede leer: la vista previa lo dice, sin papel ni «Imprimir»; «Reintentar» la trae', async ({
  page,
}) => {
  const servidor = nuevo(ENCENDIDO);
  servidor.hojaFalla = true;
  await abrir(page, servidor, conElCorte(true));
  await page.getByRole('button', BOTON).first().click();
  const vista = page.getByRole('dialog');
  await expect(
    vista.getByText('No se pudo armar el corte para la impresora de tickets'),
  ).toBeVisible();
  await expect(
    vista.getByText(/No salió papel\. El corte completo sigue en «Ver PDF»/),
  ).toBeVisible();
  await expect(vista.getByRole('button', { name: 'Imprimir', exact: true })).toHaveCount(0);

  servidor.hojaFalla = false;
  await vista.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('dialog', { name: 'Corte CC-101 en el rollo' })).toBeVisible();
  await page.waitForTimeout(UN_RATO);
  // Reimprimir nunca sale solo: sólo con «Imprimir».
  expect(await trabajos(page)).toHaveLength(0);
});
