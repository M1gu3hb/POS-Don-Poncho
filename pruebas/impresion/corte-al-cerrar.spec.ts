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
 * DP-27 · EL CORTE AL CERRAR LA CAJA, en un navegador de verdad: lo que Caja monta al cerrar
 * (`CorteEnElRolloAlCerrar` en la página y `CorteEnElRollo` en el diálogo de «Caja cerrada»), con la
 * app falsa y un «servidor» interceptado. Comprueba D3 (apagado, nada cambia), D5 (sale solo UNA vez
 * en un aparato que imprime el corte; si no, sólo el botón y ningún diálogo solo; si la hoja no se
 * lee, NO hay papel) y D7 (las copias del corte son las suyas, cada una con su «COPIA n DE m»).
 */

const guion = leerArnes();
const SESION = 's-106';
const ENCENDIDO = { imprimir_corte_en_ticket: true, ancho_papel_ticket: 80 };

interface Servidor {
  configuracion: Record<string, unknown>;
  hojaFalla: boolean;
  /** Si está, la hoja no se contesta hasta que se cumpla (el servidor lento). */
  retenerLaHoja?: Promise<void>;
  lecturasDeLaHoja: number;
  /** La hoja que contesta: la del domingo, que da el arnés al cargarse. */
  hoja: unknown;
}

interface Ventana {
  __appFalsa?: EstadoDeLaAppFalsa;
  __impresionesDelNavegador: number;
  arnes: {
    montarElCierre(caso: { sesionCajaId: string; conElDialogo?: boolean }): void;
    desmontarElCierre(): void;
    hojaDelDomingo(): unknown;
  };
}

async function abrir(
  page: Page,
  servidor: Servidor,
  aparato: { readonly perfil: PerfilDeImpresion | null } | null,
): Promise<void> {
  if (aparato !== null) {
    await page.addInitScript(instalarAppFalsa);
    await page.addInitScript((perfil) => {
      localStorage.setItem(
        'app-falsa:ajustes',
        JSON.stringify({ version: 1, perfil, modoLigero: null }),
      );
    }, aparato.perfil);
  }
  // El diálogo del navegador no se abre en la prueba: se cuenta.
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
  await page.route('**/api/caja/hoja-del-corte', async (ruta) => {
    servidor.lecturasDeLaHoja += 1;
    await servidor.retenerLaHoja;
    return servidor.hojaFalla
      ? ruta.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: false,
            error: { codigo: 'ERROR_INTERNO', mensaje: 'Se cayó la red.' },
          }),
        })
      : ruta.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, datos: servidor.hoja }),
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
}

const montar = (page: Page, conElDialogo = true) =>
  page.evaluate(
    (caso) => {
      (window as unknown as Ventana).arnes.montarElCierre(caso);
    },
    { sesionCajaId: SESION, conElDialogo },
  );
const trabajos = (page: Page) =>
  page.evaluate(() => (window as unknown as Ventana).__appFalsa?.trabajos ?? []);
const delNavegador = (page: Page) =>
  page.evaluate(() => (window as unknown as Ventana).__impresionesDelNavegador);
const conElCorte = (corte: boolean): PerfilDeImpresion => {
  const perfil = perfilPorOmision(80, { conexion: 'spooler', nombre: 'POS-80' });
  return { ...perfil, imprime: { ...perfil.imprime, corte } };
};
const nuevo = (configuracion: Record<string, unknown>): Servidor => ({
  configuracion,
  hojaFalla: false,
  lecturasDeLaHoja: 0,
  hoja: null,
});
/** Lo bastante para que un trabajo que fuera a salir ya hubiera salido. */
const UN_RATO = 1_500;
const BOTON = { name: 'Imprimir corte en ticket' } as const;

test('encendido, en un aparato que imprime el corte: sale solo, UNA vez, aunque la página se vuelva a pintar', async ({
  page,
}) => {
  const servidor = nuevo({
    ...ENCENDIDO,
    copias_de_impresion: { ticket: 1, precuenta: 1, corte: 1 },
  });
  await abrir(page, servidor, { perfil: conElCorte(true) });
  await montar(page);
  await expect.poll(async () => (await trabajos(page)).length, { timeout: 30_000 }).toBe(1);

  const [trabajo] = await trabajos(page);
  expect(trabajo?.documento.tipo).toBe('crudo');
  const papel = emular(deBase64(trabajo?.documento.base64 ?? ''), 576);
  expect(papel.alto).toBeGreaterThan(1_000);
  expect(papel.cortes).toHaveLength(1);
  expect(papel.pulsos).toEqual([]);
  // Lo dice el diálogo de «Caja cerrada», y el botón queda para otra copia; ningún diálogo solo.
  await expect(page.getByText('El corte corto se mandó a la impresora de tickets.')).toBeVisible();
  await expect(page.getByRole('button', BOTON)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Se cierra el diálogo, se vuelve a pintar la página, se monta otra vez: no sale otro papel.
  await montar(page, false);
  await page.evaluate(() => {
    (window as unknown as Ventana).arnes.desmontarElCierre();
  });
  await montar(page);
  await page.waitForTimeout(UN_RATO);
  expect(await trabajos(page)).toHaveLength(1);
  expect(await delNavegador(page)).toBe(0);
  expect(servidor.lecturasDeLaHoja).toBe(1);
});

test('con dos copias del corte, el papel trae dos cortes (las copias del corte, no las del ticket)', async ({
  page,
}) => {
  const servidor = nuevo({
    ...ENCENDIDO,
    copias_de_impresion: { ticket: 3, precuenta: 1, corte: 2 },
  });
  await abrir(page, servidor, { perfil: conElCorte(true) });
  await montar(page);
  await expect.poll(async () => (await trabajos(page)).length, { timeout: 30_000 }).toBe(1);
  const [trabajo] = await trabajos(page);
  expect(emular(deBase64(trabajo?.documento.base64 ?? ''), 576).cortes).toHaveLength(2);
});

test('apagado (como hoy en producción): no sale papel, no hay botón y ni siquiera se lee la hoja', async ({
  page,
}) => {
  const servidor = nuevo({ ancho_papel_ticket: 80 });
  await abrir(page, servidor, { perfil: conElCorte(true) });
  await montar(page);
  await page.waitForTimeout(UN_RATO);
  expect(await trabajos(page)).toHaveLength(0);
  await expect(page.getByRole('button', BOTON)).toHaveCount(0);
  expect(await page.locator('#el-cierre').innerHTML()).toBe(
    '<section aria-label="Caja cerrada correctamente"></section>',
  );
  expect(servidor.lecturasDeLaHoja).toBe(0);
});

test('encendido, pero el aparato no imprime el corte: no sale solo ni se abre nada; el botón enseña el papel', async ({
  page,
}) => {
  const servidor = nuevo(ENCENDIDO);
  await abrir(page, servidor, { perfil: conElCorte(false) });
  await montar(page);
  await expect(page.getByRole('button', BOTON)).toBeVisible();
  await page.waitForTimeout(UN_RATO);
  expect(await trabajos(page)).toHaveLength(0);
  expect(await delNavegador(page)).toBe(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', BOTON).click();
  const vista = page.getByRole('dialog', { name: 'Corte CC-106 en el rollo' });
  await expect(vista).toBeVisible();
  await expect(vista.locator('[data-documento="corte"]')).toHaveCount(1);
  await expect(vista).toContainText('DIFERENCIA');
});

test('sin la app (navegador): ningún diálogo solo; «Imprimir» abre el del navegador una vez', async ({
  page,
}) => {
  const servidor = nuevo(ENCENDIDO);
  await abrir(page, servidor, null);
  await montar(page);
  await expect(page.getByRole('button', BOTON)).toBeVisible();
  await page.waitForTimeout(UN_RATO);
  expect(await delNavegador(page)).toBe(0);

  await page.getByRole('button', BOTON).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imprimir', exact: true }).click();
  await expect.poll(() => delNavegador(page)).toBe(1);
});

test('la hoja no se puede leer: NO sale papel, se dice y se reintenta; al reintentar bien, sale una vez', async ({
  page,
}) => {
  const servidor = nuevo(ENCENDIDO);
  servidor.hojaFalla = true;
  await abrir(page, servidor, { perfil: conElCorte(true) });
  await montar(page);
  const aviso = page.getByText('No se pudo armar el corte para la impresora de tickets');
  await expect(aviso).toBeVisible();
  await expect(page.getByText(/No salió papel\. La caja sí se cerró/)).toBeVisible();
  await page.waitForTimeout(UN_RATO);
  expect(await trabajos(page)).toHaveLength(0);
  expect(await delNavegador(page)).toBe(0);

  servidor.hojaFalla = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('button', BOTON)).toBeVisible();
  await expect.poll(async () => (await trabajos(page)).length, { timeout: 30_000 }).toBe(1);
  await page.waitForTimeout(UN_RATO);
  expect(await trabajos(page)).toHaveLength(1);
});

test('mientras se lee la hoja (servidor lento): se dice que se está leyendo, sin botón ni papel', async ({
  page,
}) => {
  const servidor = nuevo(ENCENDIDO);
  let soltar: (() => void) | undefined;
  servidor.retenerLaHoja = new Promise((listo) => {
    soltar = listo;
  });
  await abrir(page, servidor, { perfil: conElCorte(false) });
  await montar(page);
  // El arnés no carga el CSS de la app: el esqueleto mide 0 px. Basta con que esté.
  await expect(page.getByRole('status', { name: 'Leyendo el corte para el rollo' })).toBeAttached();
  await expect(page.getByRole('button', BOTON)).toHaveCount(0);
  soltar?.();
  await expect(page.getByRole('button', BOTON)).toBeVisible();
  await expect(page.getByRole('status', { name: 'Leyendo el corte para el rollo' })).toHaveCount(0);
});
