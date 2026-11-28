#!/usr/bin/env node
/**
 * DP-26 · SEPARAR LA CAJA QUE NO SE CERRÓ (y se siguió cobrando en ella al día siguiente).
 *
 *   node scripts/separar-caja-olvidada.mjs --org don-poncho --sesion <uuid> \
 *     --corte 2026-11-28 --persona "Miguel · Morphiq" [--en-serio] [--respaldo <carpeta>]
 *
 *   node scripts/separar-caja-olvidada.mjs … --emitir-sql <carpeta>
 *
 * Lo de ANTES del 00:00 de `--corte` (hora de la Ciudad de México) sale a una sesión NUEVA, ya
 * cerrada, con el siguiente folio de corte y su efectivo esperado, SIN conteo; la sesión abierta se
 * queda como la caja de hoy, con sólo lo de hoy. No se borra ni se crea ninguna venta: sólo se
 * reparte. El SQL y sus razones están en `lib/separar-caja.mjs`.
 *
 * POR OMISIÓN ES ENSAYO: corre la transacción ENTERA, imprime el antes y el después, y revierte.
 * `--en-serio` la confirma. Siempre, antes, escribe el RESPALDO (todas las filas que va a tocar, en
 * JSON) en `--respaldo` —fuera del repositorio, que es público; por omisión `D:\mpos-tmp\dp26` en
 * Windows y `~/mpos-tmp/dp26` en otro sistema—, y después la verificación de sólo lectura.
 *
 * Por la conexión de sesión (5432), nunca por el pooler de transacción (DP-D92).
 *
 * `--emitir-sql <carpeta>` no se conecta a nada: escribe los cuatro textos (respaldo, ensayo, en
 * serio y verificación) para correrlos TAL CUAL por el canal SQL del proyecto cuando esta máquina
 * no alcanza el 5432. Es el mismo texto que corre aquí; no se edita a mano.
 *
 * `--alinear-alta <correlación de la separación>` es sólo para una separación hecha antes de que el
 * guion igualara el `created_at` de la caja de hoy a su apertura (la del 28-11-2026): hace eso y
 * nada más (`sqlDeAlinearLaAltaDeHoy`), también en ensayo por omisión y también con `--emitir-sql`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { argumento, cargarEntorno } from './lib/guion.mjs';
import { exigirConexionDirecta, leerEnSoloLectura } from './lib/lectura-segura.mjs';
import {
  MARCA_DE_ENSAYO,
  sqlDeAlinearLaAltaDeHoy,
  sqlDeLaSeparacion,
  sqlDeLaVerificacion,
  sqlDelRespaldo,
} from './lib/separar-caja.mjs';

cargarEntorno();
const RAIZ = process.cwd();
const slug = argumento('org');
const sesionId = argumento('sesion');
const dia = argumento('corte');
const persona = argumento('persona');
const enSerio = process.argv.includes('--en-serio');
const emitir = argumento('emitir-sql');
const alinear = argumento('alinear-alta');
if (slug === null || sesionId === null || dia === null || persona === null) {
  console.error(
    'Uso: separar-caja-olvidada.mjs --org <slug> --sesion <uuid> --corte AAAA-MM-DD ' +
      '--persona "<dueño>" [--en-serio] [--respaldo <carpeta>] [--emitir-sql <carpeta>]',
  );
  process.exit(2);
}

const { NEGOCIOS_REALES, NEGOCIOS_DE_PRUEBA, negocioAjeno } =
  await import('../packages/contracts/src/negocios/index.ts');
const negocio = [...NEGOCIOS_REALES, ...NEGOCIOS_DE_PRUEBA].find((n) => n.slug === slug);
if (negocioAjeno(slug) !== null || negocio === undefined) {
  console.error(`✗ «${slug}» no es Don Poncho ni un restaurante de prueba: no se toca.`);
  process.exit(1);
}

/** Una carpeta fuera del repositorio (que es público): ahí van el respaldo y los textos. */
function carpetaFuera(ruta) {
  const absoluta = resolve(ruta);
  const dentro = relative(RAIZ, absoluta);
  if (!dentro.startsWith('..') && !isAbsolute(dentro)) {
    console.error(`✗ ${absoluta} queda DENTRO del repositorio, que es público. Ponla fuera.`);
    process.exit(2);
  }
  mkdirSync(absoluta, { recursive: true });
  return absoluta;
}
// Con milisegundos, y sin sobrescribir nunca (`wx`): dos corridas seguidas no pisan su respaldo.
const sello = new Date()
  .toISOString()
  .replaceAll(':', '')
  .replaceAll('-', '')
  .replace('.', '')
  .slice(0, 18);
const datos = { organizacionId: negocio.id, sesionId, dia, persona };

if (alinear !== null && emitir !== null) {
  const carpeta = carpetaFuera(emitir);
  const ensayo = sqlDeAlinearLaAltaDeHoy({
    ...datos,
    correlacionDeLaSeparacion: alinear,
    ensayo: true,
  });
  const serio = sqlDeAlinearLaAltaDeHoy({
    ...datos,
    correlacionDeLaSeparacion: alinear,
    ensayo: false,
  });
  writeFileSync(join(carpeta, `${sello}-alinear-1-ensayo.sql`), ensayo.sql, {
    encoding: 'utf8',
    flag: 'wx',
  });
  writeFileSync(join(carpeta, `${sello}-alinear-2-en-serio.sql`), serio.sql, {
    encoding: 'utf8',
    flag: 'wx',
  });
  console.log(`✓ Textos de la alta en ${carpeta} (correlación en serio: ${serio.correlacion}).`);
  process.exit(0);
}

if (emitir !== null) {
  const carpeta = carpetaFuera(emitir);
  const ensayo = sqlDeLaSeparacion({ ...datos, ensayo: true });
  const serio = sqlDeLaSeparacion({ ...datos, ensayo: false });
  const archivos = {
    '1-respaldo.sql': sqlDelRespaldo(datos),
    '2-ensayo.sql': ensayo.sql,
    '3-en-serio.sql': serio.sql,
    '4-verificacion.sql': sqlDeLaVerificacion({ ...datos, correlacion: serio.correlacion }),
  };
  for (const [nombre, texto] of Object.entries(archivos)) {
    writeFileSync(join(carpeta, `${sello}-${nombre}`), texto, { encoding: 'utf8', flag: 'wx' });
  }
  console.log(`✓ Textos en ${carpeta} (correlación de la corrida en serio: ${serio.correlacion}).`);
  console.log('  Se corren TAL CUAL y en ese orden. El ensayo termina con un error a propósito:');
  console.log(`  «${MARCA_DE_ENSAYO} {…}» es el reporte, y la base revirtió todo.`);
  process.exit(0);
}

let url;
try {
  url = exigirConexionDirecta(process.env['DATABASE_URL']);
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
}
const respaldos = carpetaFuera(
  argumento(
    'respaldo',
    process.platform === 'win32' ? 'D:\\mpos-tmp\\dp26' : join(homedir(), 'mpos-tmp', 'dp26'),
  ),
);

const { Client } = createRequire(join(RAIZ, 'packages', 'data', 'package.json'))('pg');
const local = ['localhost', '127.0.0.1'].includes(url.hostname);
const cliente = new Client({
  connectionString: url.toString(),
  ...(local ? {} : { ssl: { rejectUnauthorized: false } }),
});
const avisos = [];
cliente.on('notice', (aviso) => avisos.push(aviso.message));

const pesos = (c) =>
  `$${(Number(c) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function imprimirReporte(reporte) {
  const d = reporte.dia_olvidado;
  const h = reporte.hoy;
  console.log(`  Antes (toda la caja) …… ${JSON.stringify(reporte.antes)}`);
  console.log(`  Después (las dos) ……… ${JSON.stringify(reporte.despues)}`);
  console.log(
    `  Corte ${d.serie}-${String(d.folio)} del día olvidado: ${String(d.totales.cuentas)} cuentas, ` +
      `ventas ${pesos(d.totales.ventas)}, propinas ${pesos(d.totales.propinas)}, ` +
      `efectivo esperado ${pesos(d.efectivo_esperado)} (con el fondo de ${pesos(d.fondo)}), ` +
      `de ${String(d.abierta_en)} a ${String(d.cerrada_en)}. Sin conteo.`,
  );
  console.log(
    `  Caja de hoy (sigue abierta): ${String(h.totales.cuentas)} cuentas, ventas ${pesos(h.totales.ventas)}, ` +
      `efectivo esperado ${pesos(h.efectivo_esperado)}, abierta desde ${String(h.abierta_en)}, fondo $0.00.`,
  );
}

await cliente.connect();
if (alinear !== null) {
  try {
    const { sql } = sqlDeAlinearLaAltaDeHoy({
      ...datos,
      correlacionDeLaSeparacion: alinear,
      ensayo: !enSerio,
    });
    const resultados = await cliente.query(sql);
    const ultimo = Array.isArray(resultados) ? resultados[resultados.length - 1] : resultados;
    console.log(`✓ Alta de la caja de hoy alineada: ${JSON.stringify(ultimo.rows[0]?.reporte)}`);
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    if (!enSerio && mensaje.startsWith(MARCA_DE_ENSAYO)) {
      console.log(`◦ ENSAYO (revirtió): ${mensaje.slice(MARCA_DE_ENSAYO.length).trim()}`);
    } else {
      console.error(`✗ ${mensaje}`);
      process.exitCode = 1;
    }
  } finally {
    await cliente.end();
  }
  process.exit();
}
try {
  // 1 · EL RESPALDO, antes de tocar nada.
  const respaldo = await leerEnSoloLectura(cliente, async () => {
    const { rows } = await cliente.query(sqlDelRespaldo(datos));
    return rows[0].respaldo;
  });
  const archivo = join(respaldos, `respaldo-${sello}.json`);
  writeFileSync(archivo, respaldo, { encoding: 'utf8', flag: 'wx' });
  const leido = JSON.parse(respaldo);
  console.log(
    `✓ Respaldo en ${archivo}: ${String(leido.ordenes.length)} cuentas, ${String(leido.pagos.length)} pagos, ` +
      `${String(leido.movimientos_caja.length)} movimientos, ${String(leido.devoluciones.length)} devoluciones.`,
  );
  if (!existsSync(archivo)) throw new Error('El respaldo no quedó escrito: no se sigue.');

  // 2 · LA SEPARACIÓN: una sola transacción (un bloque `do`).
  const { sql, correlacion } = sqlDeLaSeparacion({ ...datos, ensayo: !enSerio });
  let reporte;
  try {
    const resultados = await cliente.query(sql);
    const ultimo = Array.isArray(resultados) ? resultados[resultados.length - 1] : resultados;
    reporte = ultimo.rows[0]?.reporte;
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    if (!enSerio && mensaje.startsWith(MARCA_DE_ENSAYO)) {
      console.log('◦ ENSAYO: la transacción corrió entera y se REVIRTIÓ. No se escribió nada.');
      imprimirReporte(JSON.parse(mensaje.slice(MARCA_DE_ENSAYO.length).trim()));
      console.log('  Para hacerlo: el mismo comando con --en-serio.');
      process.exit(0);
    }
    console.error(`✗ ${mensaje}`);
    console.error('  La transacción se revirtió: la base quedó como estaba.');
    process.exit(1);
  }
  if (reporte === undefined) throw new Error('La separación no dejó su auditoría.');
  console.log(`✓ HECHO (correlación ${correlacion}).`);
  imprimirReporte(reporte);

  // 3 · LA VERIFICACIÓN, de sólo lectura, leída otra vez de la base.
  const verificacion = await leerEnSoloLectura(cliente, async () => {
    const { rows } = await cliente.query(sqlDeLaVerificacion({ ...datos, correlacion }));
    return rows[0].verificacion;
  });
  const v = verificacion;
  const iguales =
    JSON.stringify(v.juntas) === JSON.stringify(reporte.antes) &&
    v.dia_olvidado.arqueo === v.dia_olvidado.efectivo_esperado &&
    v.dia_olvidado.estado === 'cerrada' &&
    v.hoy.estado === 'abierta';
  writeFileSync(join(respaldos, `verificacion-${sello}.json`), JSON.stringify(v, null, 2), 'utf8');
  if (!iguales) {
    console.error('✗ La verificación de sólo lectura NO da los mismos números:');
    console.error(JSON.stringify(v, null, 2));
    process.exit(1);
  }
  console.log('✓ Verificación de sólo lectura: los mismos números, leídos otra vez de la base.');
} finally {
  await cliente.end();
}
