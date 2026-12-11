import { obtenerDb } from '@morphiqpos/data';
import { beforeAll, describe, expect, it } from 'vitest';

import { comando } from '../produccion.ts';
import { clave, exigirOk, sembrarCompanero } from '../pruebas/negocio-real.ts';
import { abrirMesa } from './mesas.ts';
import {
  cajera,
  como,
  cocinero,
  deLaCajera,
  mesas,
  mesero,
  negocio,
  sembrarElSalonQueCancela,
} from './pruebas/cancelacion-real.ts';

/**
 * DP-31 · LA MESA QUE ABRE LA CAJA, A NOMBRE DEL MESERO QUE LA ATIENDE, contra Postgres.
 *
 * En Don Poncho la dueña abre desde la caja la mesa que el mesero olvidó abrir. La cuenta quedaba a
 * su nombre y con ella la propina (`ordenes.empleado_atiende_id`). Ahora quien abre elige al mesero.
 */

let dueno = '';
let otroMesero = '';
let meseroDeBaja = '';

beforeAll(async () => {
  await sembrarElSalonQueCancela();
  dueno = await sembrarCompanero(negocio, { nombre: 'Ale', rol: 'dueno' });
  otroMesero = await sembrarCompanero(negocio, { nombre: 'Emilio', rol: 'mesero' });
  meseroDeBaja = await sembrarCompanero(negocio, { nombre: 'Alan', rol: 'mesero' });
  await obtenerDb()
    .updateTable('empleos')
    .set({ activo: false })
    .where('id', '=', meseroDeBaja)
    .execute();
});

const delDueno = () => como(dueno, 'dueno', true);

function abrir(numero: number, ambito: ReturnType<typeof mesero>, atiende?: string) {
  return comando(abrirMesa, {
    entrada: { mesaId: mesas[numero - 1] ?? '', personas: 2, ...(atiende ? { atiende } : {}) },
    ambito,
    idempotencyKey: clave(),
  });
}

async function quienAtiende(numero: number, ordenId: string) {
  const db = obtenerDb();
  const orden = await db
    .selectFrom('ordenes')
    .select('empleado_atiende_id')
    .where('id', '=', ordenId)
    .executeTakeFirstOrThrow();
  const mesa = await db
    .selectFrom('mesas')
    .select('empleado_atiende_id')
    .where('id', '=', mesas[numero - 1] ?? '')
    .executeTakeFirstOrThrow();
  return { orden: orden.empleado_atiende_id, mesa: mesa.empleado_atiende_id };
}

describe('abrir una mesa a nombre del mesero que la atiende', () => {
  it('la dueña la abre para Emilio: la cuenta y la mesa quedan a nombre de Emilio', async () => {
    const { ordenId } = exigirOk(await abrir(1, delDueno(), otroMesero), 'abrir');
    expect(await quienAtiende(1, ordenId)).toEqual({ orden: otroMesero, mesa: otroMesero });

    // Quien hizo el movimiento sigue siendo la dueña: la bitácora de la mesa no miente.
    const evento = await obtenerDb()
      .selectFrom('eventos_mesa')
      .select('empleado_id')
      .where('orden_id', '=', ordenId)
      .executeTakeFirstOrThrow();
    expect(evento.empleado_id).toBe(dueno);
  });

  it('la caja también puede abrirla a nombre de un mesero', async () => {
    const { ordenId } = exigirOk(await abrir(2, deLaCajera(), otroMesero), 'abrir');
    expect((await quienAtiende(2, ordenId)).orden).toBe(otroMesero);
  });

  it('sin elegir mesero, la atiende quien la abre (como siempre)', async () => {
    const { ordenId } = exigirOk(await abrir(3, deLaCajera()), 'abrir');
    expect(await quienAtiende(3, ordenId)).toEqual({ orden: cajera, mesa: cajera });
  });

  it('un mesero no abre mesas a nombre de un compañero', async () => {
    const r = await abrir(4, mesero(), otroMesero);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.datos?.['regla']).toBe('MOVIMIENTO_NO_PERMITIDO');
    const mesa = await obtenerDb()
      .selectFrom('mesas')
      .select(['estado', 'orden_activa_id'])
      .where('id', '=', mesas[3] ?? '')
      .executeTakeFirstOrThrow();
    expect(mesa).toEqual({ estado: 'libre', orden_activa_id: null });
  });

  it('un mesero que se nombra a sí mismo abre normal', async () => {
    const { ordenId } = exigirOk(await abrir(5, mesero(), negocio.empleoId), 'abrir');
    expect((await quienAtiende(5, ordenId)).orden).toBe(negocio.empleoId);
  });

  it('no se puede elegir a un mesero dado de baja ni a quien no es mesero', async () => {
    for (const elegido of [meseroDeBaja, cocinero]) {
      const r = await abrir(6, delDueno(), elegido);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.datos?.['regla']).toBe('ACCESO_NO_ENCONTRADO');
    }
  });
});
