import type { Ambito } from '@morphiqpos/contracts';
import { obtenerDb } from '@morphiqpos/data';
import { sql } from 'kysely';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  firmarAutorizacion,
  type CargaDeAutorizacion,
  type ParaQueSeAutoriza,
} from '../identidad/supervisor.ts';
import { comando } from '../produccion.ts';
import {
  abrirCajaReal,
  ambitoDe,
  armarVenta,
  clave,
  cobrarEnEfectivo,
  exigirOk,
  sembrarCompanero,
  sembrarNegocio,
  sembrarProducto,
  sembrarSucursal,
} from '../pruebas/negocio-real.ts';
import { devolverVentaConPin } from './devolucion-con-pin.ts';

/**
 * DP-31 · DEVOLVER UNA VENTA PIDE USUARIO Y PIN, SIEMPRE, contra Postgres.
 *
 * La caja de Don Poncho trabaja con la sesión del dueño. Sin la firma de un gerente, administrador
 * o dueño (`para: 'devolucion'`, atada a ESA venta, vigente y de un solo uso), el servidor no
 * devuelve nada, ni siquiera al dueño con su sesión abierta.
 */

const SECRETO = 'secreto_de_integracion_de_la_devolucion_con_pin_2026';
vi.mock('@morphiqpos/contracts', async (original) => ({
  ...(await original<typeof import('@morphiqpos/contracts')>()),
  validarEntorno: () => ({ SESSION_SECRET: SECRETO }),
}));

let dueno: Ambito;
let gerenteId = '';
let organizacionId = '';
let lineasDe = new Map<string, string>();
let ventas: string[] = [];

beforeAll(async () => {
  const negocio = await sembrarNegocio({ nombre: 'Barbacoa de la devolución', rol: 'dueno' });
  const sucursal = await sembrarSucursal(negocio, { terminales: ['Caja 1'] });
  organizacionId = negocio.organizacionId;
  dueno = ambitoDe(negocio, sucursal.sucursalId, sucursal.terminales[0] ?? null);
  gerenteId = await sembrarCompanero(negocio, { nombre: 'La Gerente', rol: 'gerente' });
  const taco = await sembrarProducto(negocio, sucursal.almacenId, {
    nombre: 'Taco de barbacoa',
    precioCentavos: 3_500n,
    existencia: '100',
  });
  await abrirCajaReal(dueno);
  lineasDe = new Map();
  ventas = [];
  for (let i = 0; i < 4; i += 1) {
    const venta = await armarVenta(dueno, [{ productoId: taco.productoId, cantidad: '2' }]);
    exigirOk(await cobrarEnEfectivo(dueno, venta.ordenId, venta.totalCentavos), 'venta.cobrar');
    const linea = await obtenerDb()
      .selectFrom('orden_lineas')
      .select('id')
      .where('orden_id', '=', venta.ordenId)
      .executeTakeFirstOrThrow();
    lineasDe.set(venta.ordenId, linea.id);
    ventas.push(venta.ordenId);
  }
});

interface Firma {
  readonly cuenta: string;
  readonly para?: ParaQueSeAutoriza;
  readonly supervisor?: string;
  readonly rol?: string;
  readonly venceEnSegundos?: number;
  readonly n?: string;
}

function firma(f: Firma): string {
  const carga: CargaDeAutorizacion = {
    org: organizacionId,
    supervisor: f.supervisor ?? gerenteId,
    rol: f.rol ?? 'gerente',
    solicita: dueno.empleoId,
    exp: Math.floor(Date.now() / 1000) + (f.venceEnSegundos ?? 120),
    n: f.n ?? clave(),
    cuenta: f.cuenta,
    para: f.para ?? 'devolucion',
  };
  return firmarAutorizacion(carga, SECRETO);
}

function devolver(ordenId: string, autorizacion: string) {
  return comando(devolverVentaConPin, {
    entrada: {
      ordenId,
      lineas: [{ ordenLineaId: lineasDe.get(ordenId) ?? '', cantidad: '1' }],
      metodo: 'efectivo',
      motivo: 'El cliente no lo quiso',
      autorizacion,
    },
    ambito: dueno,
    idempotencyKey: clave(),
  });
}

const devolucionesDe = async (ordenId: string) =>
  (
    await obtenerDb()
      .selectFrom('devoluciones')
      .select('id')
      .where('orden_id', '=', ordenId)
      .execute()
  ).length;

describe('devolver pide el usuario y el PIN de un mando', () => {
  it('sin firma, ni el dueño con su sesión devuelve', async () => {
    const venta = ventas[0] ?? '';
    const r = await comando(devolverVentaConPin, {
      entrada: {
        ordenId: venta,
        lineas: [{ ordenLineaId: lineasDe.get(venta) ?? '', cantidad: '1' }],
        metodo: 'efectivo',
        motivo: 'El cliente no lo quiso',
      },
      ambito: dueno,
      idempotencyKey: clave(),
    });
    expect(r.ok).toBe(false);
    expect(await devolucionesDe(venta)).toBe(0);
  });

  it('con una firma de otra venta, de otra cosa o vencida, no devuelve', async () => {
    const venta = ventas[0] ?? '';
    for (const mala of [
      firma({ cuenta: ventas[1] ?? '' }),
      firma({ cuenta: venta, para: 'cancelacion' }),
      firma({ cuenta: venta, venceEnSegundos: -5 }),
      firma({ cuenta: venta, rol: 'mesero' }),
    ]) {
      const r = await devolver(venta, mala);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.datos?.['regla']).toBe('PUESTO_NO_OTORGABLE');
    }
    expect(await devolucionesDe(venta)).toBe(0);
  });

  it('con la firma de la gerente devuelve, y la auditoría dice quién autorizó', async () => {
    const venta = ventas[1] ?? '';
    exigirOk(await devolver(venta, firma({ cuenta: venta })), 'devolver');
    expect(await devolucionesDe(venta)).toBe(1);
    const fila = await obtenerDb()
      .selectFrom('auditoria')
      .select(sql<string>`payload ->> 'autorizadoPor'`.as('autorizadoPor'))
      .where('organizacion_id', '=', organizacionId)
      .where('accion', '=', 'venta.devolver_venta')
      .where('entidad_id', '=', venta)
      .where(sql<string>`payload ->> 'resultado'`, '=', 'ok')
      .executeTakeFirstOrThrow();
    expect(fila.autorizadoPor).toBe(gerenteId);
  });

  it('el dueño puede firmar con su propio PIN', async () => {
    const venta = ventas[2] ?? '';
    exigirOk(
      await devolver(venta, firma({ cuenta: venta, supervisor: dueno.empleoId, rol: 'dueno' })),
      'devolver',
    );
    expect(await devolucionesDe(venta)).toBe(1);
  });

  it('la firma es de un solo uso', async () => {
    const venta = ventas[3] ?? '';
    const una = firma({ cuenta: venta });
    exigirOk(await devolver(venta, una), 'primera');
    const r = await devolver(venta, una);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.datos?.['regla']).toBe('AUTORIZACION_USADA');
    expect(await devolucionesDe(venta)).toBe(1);
  });
});
