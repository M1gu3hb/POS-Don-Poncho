import { expect, test, type Locator, type Page } from '@playwright/test';

import { abrirLaTarjeta, cajaTactil, cobrarConElDedo, MEDIANA } from './ayudantes/caja-tactil.ts';
import { moverLaCajaAAyer } from './ayudantes/caja-de-ayer.ts';
import { pedirLaCuenta } from './ayudantes/cancelar-desde-la-mesa.ts';
import { sesionDeLaCaja } from './ayudantes/conciliacion.ts';
import {
  abrirLaCaja,
  abrirLaMesa,
  alMapa,
  CARTA,
  comandar,
  cerrarElTicket,
  cuentaEnElServidor,
  esperadoDelCajon,
  pesos,
  yaAbierto,
  type PlatilloPedido,
} from './ayudantes/mesas-heredadas.ts';
import { Equipo, personaDe } from './ayudantes/roles.ts';
import {
  cabecerasDeEscrituraDePrueba,
  exigirDemostracion,
  soltarLaCaja,
  vigilarFallos,
} from './ayudantes/sesion.ts';

/**
 * DP-26 · LA CAJA QUE SE QUEDÓ ABIERTA DE AYER, con el dedo (1024×768).
 *
 * Una caja se quedó abierta el domingo 22-11 y el sábado 28-11 se siguió cobrando en ella. Ahora el
 * servidor se niega a cobrar con una caja de un día de trabajo anterior, y la pantalla lo dice:
 *
 *   1 · caja abierta de ayer → al entrar a /caja se ve el aviso grande; tocar cobrar una mesa no
 *       cobra y deja el aviso (no sólo un toast);
 *   2 · «Hacer el corte pendiente» → corte con conteo → cierra → «Abrir la caja de hoy» → cobrar pasa;
 *   3 · la dueña ve el aviso en el Tablero, con su «Ir a la Caja»;
 *   4 · «Corte sin conteo» pide PIN: el de la cajera no sirve, el del gerente sí, y la caja cierra.
 *
 * El servidor usa su propio reloj, así que «de ayer» se hace moviendo `sesiones_caja.abierta_en` un
 * día atrás en la base desechable de la suite (`ayudantes/caja-de-ayer.ts`).
 */

const SLUG = 'prueba-restaurante';
const FONDO_CENTAVOS = 150_000;
const PEDIDO: readonly PlatilloPedido[] = [
  { nombre: CARTA.arrachera.nombre, veces: 1 },
  { nombre: CARTA.cerveza.nombre, veces: 2 },
  { nombre: CARTA.guacamole.nombre, veces: 1 },
];
const AVISO = /sigue abierta desde/;

const elAviso = (caja: Page): Locator => caja.getByRole('alert').filter({ hasText: AVISO });

/** Efectivo sin propina con un billete que alcanza, y el botón «Cobrar $…» listo. */
async function dejarListoElEfectivo(tarjeta: Locator): Promise<void> {
  await tarjeta.getByRole('button', { name: 'Sin propina', exact: true }).tap();
  await tarjeta.getByRole('button', { name: '$1,000', exact: true }).tap();
  await expect(tarjeta.getByRole('button', { name: /^Cobrar \$/ })).toBeEnabled();
}

test.describe('la caja de ayer, con el dedo', () => {
  test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

  test.beforeAll(async ({ playwright }, info) => {
    await exigirDemostracion(playwright, info, SLUG);
  });

  test('aviso, corte con conteo, tablero y corte sin conteo con PIN', async ({ browser }, info) => {
    test.skip(
      info.project.name !== 'escritorio',
      'La caja es la PC táctil: la prueba pone su tamaño.',
    );
    test.setTimeout(10 * 60_000);
    const equipo = new Equipo(browser, SLUG);
    const duena = await equipo.pagina(info, 'dueno');
    const reinicio = await duena.request.post('/api/pruebas/resetear', {
      headers: cabecerasDeEscrituraDePrueba(),
      data: { confirmacion: 'RESETEAR' },
      timeout: 120_000,
    });
    expect(reinicio.status(), `resetear: ${await reinicio.text()}`).toBe(200);
    const rosa = await equipo.pagina(info, 'cajero');
    const lupita = await equipo.pagina(info, 'mesero');
    const gerente = personaDe(SLUG, 'gerente');
    const cajera = personaDe(SLUG, 'cajero');
    await rosa.goto('/');
    await rosa.waitForURL(/\/caja$/);
    await lupita.goto('/');
    await lupita.waitForURL(/\/mesero$/);
    if ((await sesionDeLaCaja(rosa)) === null) await abrirLaCaja(rosa, FONDO_CENTAVOS);

    const servir = async (mesa: number): Promise<string> => {
      const { ordenId } = await abrirLaMesa(lupita, duena, mesa, 2);
      await comandar(lupita, mesa, PEDIDO);
      await alMapa(lupita);
      await pedirLaCuenta(lupita, ordenId);
      return ordenId;
    };

    /** «Abrir la caja de hoy» del aviso: el flujo de apertura de siempre, y la caja queda abierta. */
    const abrirLaCajaDeHoy = async (caja: Page, fondoCentavos: number): Promise<void> => {
      await caja.getByRole('button', { name: 'Abrir la caja de hoy' }).tap();
      const apertura = caja.getByRole('dialog').filter({ hasText: 'Efectivo inicial contado' });
      await yaAbierto(apertura);
      await apertura.getByPlaceholder('0.00').fill(pesos(fondoCentavos));
      await apertura.getByRole('button', { name: 'Abrir caja' }).tap();
      await expect(caja.getByText(/abierta. Ya puedes cobrar./).first()).toBeVisible({
        timeout: 30_000,
      });
    };

    // ── 1 · LA CAJA DE AYER ──────────────────────────────────────────────────
    const ordenDeAyer = await servir(2);
    const sesionDeAyer = await sesionDeLaCaja(rosa);
    expect(sesionDeAyer, 'La caja de Rosa no está abierta.').not.toBeNull();
    expect(await moverLaCajaAAyer(sesionDeAyer ?? ''), 'No se movió la caja a ayer.').toBe(1);

    const caja = await cajaTactil(browser, info, rosa, MEDIANA);
    // Los 422 del cobro rechazado son la respuesta que la prueba espera.
    let esperandoElRechazo = false;
    const fallos = vigilarFallos(caja, { sondeando: () => esperandoElRechazo });

    await test.step('al entrar a /caja se ve el aviso grande, arriba de todo', async () => {
      const aviso = elAviso(caja);
      await expect(aviso).toBeVisible({ timeout: 20_000 });
      await expect(aviso).toContainText('Haz su corte antes de cobrar');
      await expect(caja.getByRole('button', { name: 'Hacer el corte pendiente' })).toBeVisible();
      await expect(caja.getByRole('button', { name: 'Corte sin conteo' })).toBeVisible();
      // Grande y táctil: ocupa el ancho y sus botones miden 44 px o más.
      const medidas = await aviso.evaluate((el) => {
        const caja = el.getBoundingClientRect();
        const botones = [...el.querySelectorAll('button')].map((b) => {
          const r = b.getBoundingClientRect();
          return { alto: Math.round(r.height), ancho: Math.round(r.width) };
        });
        return { ancho: Math.round(caja.width), botones };
      });
      expect(medidas.ancho).toBeGreaterThan(MEDIANA.width / 2);
      for (const boton of medidas.botones) {
        expect(boton.alto).toBeGreaterThanOrEqual(44);
        expect(boton.ancho).toBeGreaterThanOrEqual(44);
      }
    });

    await test.step('tocar cobrar una mesa: el servidor no cobra y el aviso grande se queda', async () => {
      const tarjeta = await abrirLaTarjeta(caja, 2);
      await dejarListoElEfectivo(tarjeta);
      esperandoElRechazo = true;
      const respuesta = caja.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/venta/cobrar' && r.request().method() === 'POST',
      );
      await tarjeta.getByRole('button', { name: /^Cobrar \$/ }).tap();
      const cobro = await respuesta;
      esperandoElRechazo = false;
      expect(cobro.status()).toBe(422);
      const cuerpo = (await cobro.json()) as {
        readonly error?: { readonly datos?: { readonly regla?: string } };
      };
      expect(cuerpo.error?.datos?.regla).toBe('CAJA_PENDIENTE_DE_CORTE');
      await expect(elAviso(caja)).toBeVisible();
      await expect(caja.getByRole('button', { name: 'Hacer el corte pendiente' })).toBeVisible();
      expect((await cuentaEnElServidor(duena, ordenDeAyer)).estado).not.toBe('pagada');
    });

    // ── 2 · EL CORTE CON CONTEO ──────────────────────────────────────────────
    await test.step('«Hacer el corte pendiente»: corte con conteo, cierra, y se abre la caja de hoy', async () => {
      // La cuenta de la mesa 2 sigue VIVA: el corte de la caja de otro día no la espera (la cobra la
      // caja de hoy). Con ese bloqueo, la caja vieja no cerraba y la nueva no cobraba: nadie cobraba.
      const esperado = await esperadoDelCajon(rosa);
      await caja.getByRole('button', { name: 'Hacer el corte pendiente' }).tap();
      const cierre = caja.getByRole('dialog').filter({ hasText: 'Cierre de caja diario' });
      await yaAbierto(cierre);
      await cierre.getByPlaceholder('0.00').nth(0).fill(pesos(esperado));
      await cierre.getByPlaceholder('0.00').nth(1).fill(pesos(esperado));
      await cierre.getByRole('button', { name: /^Cerrar (caja del día|esta caja)$/ }).tap();
      await expect(cierre).toBeHidden({ timeout: 60_000 });
      expect(await sesionDeLaCaja(rosa), 'La caja de ayer sigue abierta.').toBeNull();
      // El diálogo de «Caja cerrada correctamente» se despide; queda el aviso de que ya se cortó.
      await caja.keyboard.press('Escape');
      await expect(caja.getByText('El corte pendiente quedó hecho.')).toBeVisible({
        timeout: 20_000,
      });
      await abrirLaCajaDeHoy(caja, esperado);
      await expect(elAviso(caja)).toHaveCount(0);
    });

    await test.step('con la caja de hoy, la mesa que quedó viva se cobra, y cobrar ya pasa', async () => {
      const deLaMesa2 = await abrirLaTarjeta(caja, 2);
      await dejarListoElEfectivo(deLaMesa2);
      expect((await cobrarConElDedo(caja, deLaMesa2)).ok).toBe(true);
      await cerrarElTicket(caja);
      expect((await cuentaEnElServidor(duena, ordenDeAyer)).estado).toBe('pagada');

      const ordenDeHoy = await servir(3);
      const tarjeta = await abrirLaTarjeta(caja, 3);
      await dejarListoElEfectivo(tarjeta);
      expect((await cobrarConElDedo(caja, tarjeta)).ok).toBe(true);
      await cerrarElTicket(caja);
      expect((await cuentaEnElServidor(duena, ordenDeHoy)).estado).toBe('pagada');
      fallos();
    });

    // ── 3 · EL TABLERO DE LA DUEÑA ───────────────────────────────────────────
    const sesionDeHoy = await sesionDeLaCaja(rosa);
    expect(sesionDeHoy, 'La caja de hoy no está abierta.').not.toBeNull();
    expect(await moverLaCajaAAyer(sesionDeHoy ?? ''), 'No se movió la caja a ayer.').toBe(1);

    await test.step('la dueña ve el aviso en el Tablero, con su «Ir a la Caja»', async () => {
      await duena.goto('/');
      const aviso = duena.getByRole('alert').or(duena.getByRole('status')).filter({
        hasText: AVISO,
      });
      await expect(aviso).toBeVisible({ timeout: 30_000 });
      const enlace = aviso.getByRole('link', { name: 'Ir a la Caja' });
      await expect(enlace).toBeVisible();
      await enlace.click();
      await duena.waitForURL(/\/caja$/);
    });

    // ── 4 · EL CORTE SIN CONTEO ──────────────────────────────────────────────
    await test.step('«Corte sin conteo»: el PIN de la cajera no sirve, el del gerente sí', async () => {
      // Otra página, sin el vigilante: el 403 del PIN malo es lo que se espera aquí.
      const otra = await cajaTactil(browser, info, rosa, MEDIANA);
      await expect(elAviso(otra)).toBeVisible({ timeout: 20_000 });
      await otra.getByRole('button', { name: 'Corte sin conteo' }).tap();
      const dialogo = otra.getByRole('dialog').filter({ hasText: 'Úsalo sólo si nadie contó' });
      await yaAbierto(dialogo);
      await expect(dialogo).toContainText(
        'Queda marcado “sin conteo” en el corte y en la auditoría.',
      );

      const quien = dialogo.getByRole('group', { name: 'Quién autoriza' });
      await quien.getByRole('button', { name: gerente.nombre }).tap();
      await dialogo.locator('#corte-sin-conteo-pin').fill(cajera.pin);
      await dialogo.getByRole('button', { name: 'Autorizar' }).tap();
      await expect(dialogo.getByRole('alert')).toContainText(/PIN/);
      expect(await sesionDeLaCaja(rosa), 'Con el PIN de la cajera no debía cerrar.').toBe(
        sesionDeHoy,
      );

      await dialogo.locator('#corte-sin-conteo-pin').fill(gerente.pin);
      const cierre = otra.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/caja/cerrar' && r.request().method() === 'POST',
      );
      await dialogo.getByRole('button', { name: 'Autorizar' }).tap();
      expect((await cierre).status(), 'El servidor no aceptó el corte sin conteo.').toBe(200);
      await expect(dialogo).toBeHidden({ timeout: 30_000 });
      expect(await sesionDeLaCaja(rosa), 'La caja sigue abierta.').toBeNull();

      await expect(otra.getByText('El corte pendiente quedó hecho.')).toBeVisible({
        timeout: 20_000,
      });
      await abrirLaCajaDeHoy(otra, FONDO_CENTAVOS);
      expect(await sesionDeLaCaja(rosa)).not.toBeNull();
      await otra.context().close();
    });

    // El aparato se queda sin caja: la siguiente prueba de la suite abre la suya.
    await soltarLaCaja(rosa);
    await caja.context().close();
  });
});
