import { createRequire } from 'node:module';
import { join } from 'node:path';

/**
 * DP-26 · UNA CAJA «DE AYER», para la prueba del corte pendiente.
 *
 * El servidor decide el día de trabajo con SU reloj: no hay forma de pedirle «hoy es sábado». Lo que
 * sí se puede, en la base DESECHABLE de la suite, es mover la apertura de la sesión de caja un día
 * atrás: para el servidor esa caja se abrió el día de trabajo anterior y sigue abierta, que es
 * exactamente la caja del domingo 22-11 que alguien siguió usando el sábado.
 *
 * ── Sólo en la base de la suite ─────────────────────────────────────────────
 * Habla con la base por `DATABASE_URL` (el paquete `pg` de `packages/data`, como
 * `scripts/exportar-negocio.mjs`), y se NIEGA si el servidor de la URL no es `localhost` o
 * `127.0.0.1`: ni un despliegue ni la base de nadie más se toca desde una prueba. Sin
 * `DATABASE_URL` usa la de `scripts/base-desechable.mjs` (puerto `MORPHIQPOS_BASE_DESECHABLE_PUERTO`,
 * 5435 por omisión).
 */

interface Cliente {
  connect(): Promise<void>;
  query(texto: string, valores: readonly unknown[]): Promise<{ readonly rowCount: number | null }>;
  end(): Promise<void>;
}

const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** La URL de la base de la suite, o el motivo por el que no se puede tocar. */
export function urlDeLaBaseDeLaSuite(): string {
  const puerto = process.env['MORPHIQPOS_BASE_DESECHABLE_PUERTO'] ?? '5435';
  const url =
    process.env['DATABASE_URL'] ??
    `postgres://morphiqpos@localhost:${puerto}/morphiqpos_desechable`;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error('DATABASE_URL no es una URL: la prueba no mueve ninguna caja.');
  }
  if (!HOSTS_LOCALES.has(host)) {
    throw new Error(
      `La base «${host}» no es local: la prueba del corte pendiente sólo mueve cajas en la base desechable de la suite.`,
    );
  }
  return url;
}

/**
 * Mueve un día atrás la apertura de la sesión de caja (y su `created_at`): queda abierta, de un
 * día de trabajo anterior. Devuelve cuántas filas cambió (debe ser 1).
 */
export async function moverLaCajaAAyer(sesionCajaId: string): Promise<number> {
  const url = urlDeLaBaseDeLaSuite();
  const requerir = createRequire(join(process.cwd(), 'packages', 'data', 'package.json'));
  const { Client } = requerir('pg') as {
    Client: new (opciones: { connectionString: string }) => Cliente;
  };
  const cliente = new Client({ connectionString: url });
  await cliente.connect();
  try {
    const resultado = await cliente.query(
      `update sesiones_caja
          set abierta_en = abierta_en - interval '1 day',
              created_at = created_at - interval '1 day'
        where id = $1 and estado = 'abierta'`,
      [sesionCajaId],
    );
    return resultado.rowCount ?? 0;
  } finally {
    await cliente.end();
  }
}
