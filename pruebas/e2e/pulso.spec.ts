import { expect, test, type Page } from '@playwright/test';

import {
  cancelarLaCuentaDeLaMesa,
  comandaNueva,
  escribir,
  resetearLaDemo,
  SLUG,
} from './ayudantes/modo-espera.ts';
import { Equipo } from './ayudantes/roles.ts';
import { exigirDemostracion } from './ayudantes/sesion.ts';

/**
 * DP-35 · EL PULSO: una pantalla olvidada casi no pregunta, y aun así ningún pedido se pierde.
 *
 * El reloj lo adelanta Playwright (setenta minutos sin tocar pasan en un instante); lo que se mide
 * después es tiempo de verdad contra el servidor de verdad. Corre en serie (`--workers=1`): la
 * actividad de una prueba despertaría los aparatos de otra.
 */

/** Las llamadas a la API que hace una pantalla mientras pasa `ms` de tiempo real. */
async function llamadasEn(pagina: Page, ms: number): Promise<string[]> {
  const vistas: string[] = [];
  const anotar = (peticion: { url: () => string }): void => {
    const { pathname } = new URL(peticion.url());
    if (pathname.startsWith('/api/')) vistas.push(pathname);
  };
  pagina.on('request', anotar);
  // Aquí la espera ES lo que se prueba: cuántas veces pregunta en ese rato.
  await new Promise((seguir) => setTimeout(seguir, ms));
  pagina.off('request', anotar);
  return vistas;
}

async function abrir(pagina: Page, ruta: string): Promise<void> {
  await pagina.clock.install();
  await pagina.goto(ruta);
  await expect(pagina.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

const comanda = (cocina: Page) => cocina.getByText(/guacamole/i).first();

test.describe('el pulso del aparato', () => {
  test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

  test.beforeAll(async ({ playwright, browser }, info) => {
    await exigirDemostracion(playwright, info, SLUG);
    await resetearLaDemo(await new Equipo(browser, SLUG).pagina(info, 'dueno'));
  });

  test('una Caja olvidada pregunta tres veces por minuto; al tocarla, en el momento', async ({
    browser,
  }, info) => {
    const caja = await new Equipo(browser, SLUG).pagina(info, 'cajero');
    await abrir(caja, '/caja');
    await caja.clock.fastForward('01:10:00');
    await llamadasEn(caja, 3_000);
    const olvidada = await llamadasEn(caja, 45_000);
    expect(olvidada.length, olvidada.join(' ')).toBeLessThanOrEqual(3);
    expect(olvidada.length).toBeGreaterThanOrEqual(1);

    const alTocar = caja.waitForRequest('**/api/pulso', { timeout: 1_500 });
    await caja.mouse.click(2, 2);
    await alTocar;
  });

  test('Cocina: trabajando ve la comanda en 4 s; olvidada la ve en 21 s y vuelve a su paso', async ({
    browser,
  }, info) => {
    const equipo = new Equipo(browser, SLUG);
    const duena = await equipo.pagina(info, 'dueno');
    const cocina = await equipo.pagina(info, 'cocina');
    await cancelarLaCuentaDeLaMesa(duena);
    try {
      await abrir(cocina, '/cocina');
      await comandaNueva(duena);
      await expect(comanda(cocina)).toBeVisible({ timeout: 4_000 });
      await cancelarLaCuentaDeLaMesa(duena);
      await expect(comanda(cocina)).toHaveCount(0);

      await cocina.clock.fastForward('01:10:00');
      await llamadasEn(cocina, 3_000);
      await comandaNueva(duena);
      await expect(comanda(cocina)).toBeVisible({ timeout: 21_000 });
      expect((await llamadasEn(cocina, 12_000)).length).toBeGreaterThanOrEqual(3);
    } finally {
      await cancelarLaCuentaDeLaMesa(duena);
    }
  });

  test('Caja: si `/api/pulso` se cae, la cuenta pedida llega igual por las rutas de siempre', async ({
    browser,
  }, info) => {
    const equipo = new Equipo(browser, SLUG);
    const duena = await equipo.pagina(info, 'dueno');
    const caja = await equipo.pagina(info, 'cajero');
    await cancelarLaCuentaDeLaMesa(duena);
    await caja.route('**/api/pulso', (ruta) => ruta.fulfill({ status: 500, body: 'roto' }));
    try {
      await abrir(caja, '/caja');
      const ordenId = await comandaNueva(duena);
      await escribir(duena, '/api/restaurante/solicitar-cuenta', {
        aunConPendientes: true,
        ordenId,
      });
      await expect(caja.getByText(/Mesa 7\b/).first()).toBeVisible({ timeout: 8_000 });
    } finally {
      await cancelarLaCuentaDeLaMesa(duena);
    }
  });

  test('Cocina: se corta la red, no se borra nada, y al volver llega lo que faltaba', async ({
    browser,
  }, info) => {
    const equipo = new Equipo(browser, SLUG);
    const duena = await equipo.pagina(info, 'dueno');
    const cocina = await equipo.pagina(info, 'cocina');
    await cancelarLaCuentaDeLaMesa(duena);
    try {
      await abrir(cocina, '/cocina');
      await cocina.context().setOffline(true);
      await comandaNueva(duena);
      await llamadasEn(cocina, 8_000);
      await expect(comanda(cocina)).toHaveCount(0);
      await cocina.context().setOffline(false);
      await expect(comanda(cocina)).toBeVisible({ timeout: 5_000 });
    } finally {
      await cancelarLaCuentaDeLaMesa(duena);
    }
  });

  test('la entrada: una tecla atorada no manda intentos, y tras el bloqueo espera y lo dice', async ({
    page,
  }) => {
    let intentos = 0;
    let estado = 401;
    // Contesta la prueba y no el servidor: su límite de intentos es de todas las suites.
    await page.route('**/api/auth/entrar', async (ruta) => {
      intentos += 1;
      await ruta.fulfill({
        status: estado,
        json: { ok: false, error: { codigo: 'X', mensaje: 'No se pudo entrar' } },
      });
    });
    await page.goto('/');
    await page.locator('.user-tile').first().click();

    // Playwright marca `repeat` en cada `down` de una tecla que ya está abajo.
    for (let i = 0; i < 40; i += 1) await page.keyboard.down('5');
    await page.keyboard.up('5');
    expect(intentos).toBe(0);

    await page.keyboard.press('Backspace');
    for (const digito of '9999') await page.keyboard.press(digito);
    await expect.poll(() => intentos).toBe(1);
    // Con un intento en camino el teclado no recibe dígitos: se teclea cuando vuelve.
    await expect(page.getByRole('button', { name: '9', exact: true })).toBeEnabled();

    estado = 429;
    for (const digito of '9999') await page.keyboard.press(digito);
    await expect.poll(() => intentos, { timeout: 3_000 }).toBe(2);
    await expect(page.getByText(/Podrás teclear en \d+ s/)).toBeVisible();
    for (const digito of '99999999') await page.keyboard.press(digito);
    await llamadasEn(page, 1_500);
    expect(intentos).toBe(2);

    // El bloqueo es de esa persona: otra puede entrar en el momento.
    await page.locator('.user-tile').nth(1).click();
    await expect(page.getByText(/Podrás teclear en \d+ s/)).toHaveCount(0);
    for (const digito of '9999') await page.keyboard.press(digito);
    await expect.poll(() => intentos, { timeout: 3_000 }).toBe(3);
  });
});
