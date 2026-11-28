import 'server-only';

import { PAQUETES_MOSTRADOR } from '@morphiqpos/contracts';
import type { Transaccion } from '@morphiqpos/data';
import { repoCaja } from '@morphiqpos/data';
import { z } from 'zod';

import { definirComando } from '../definicion.ts';
import {
  leerReglaDelDia,
  pendienteDeCorte,
  type CajaPendiente,
  type ReglaDelDia,
} from './corte-pendiente.ts';
import { cajasDeLaSucursal, type CajaEnOtraTerminal } from './traer.ts';
import { nombreDeLaCaja } from './lugares.ts';
import type { LugarLibre } from './traer.ts';

/**
 * El estado del turno para la pantalla de corte (F1.1-C-10).
 *
 * ── Lo que esta consulta NO devuelve, y es la decisión que importa ─────────
 * **No devuelve el efectivo esperado antes del conteo.** El conteo es a ciegas:
 * si la pantalla dice «deberías tener $4,380.00» antes de contar, nadie cuenta
 * — se teclea esa cifra y el corte deja de servir para lo único que sirve, que
 * es detectar un faltante. Cuando ya recibió el efectivo contado, devuelve el
 * esperado y la diferencia calculados aquí, sin una fórmula paralela en el
 * navegador.
 *
 * `cerrarCaja` vuelve a derivar el número dentro de su propia transacción. La
 * vista previa puede cambiar si entra otra venta antes del clic final; el corte
 * y el PDF siempre conservan el resultado definitivo de esa transacción.
 */

const ROLES = ['cajero', 'gerente', 'administrador', 'dueno'] as const;
export const entradaEstadoCaja = z.object({
  efectivoContadoCentavos: z.number().int().nonnegative().max(1_000_000_000).optional(),
});

export interface MovimientoVisible {
  readonly tipo: string;
  readonly montoCentavos: string;
  readonly motivo: string | null;
  readonly registradoEn: string;
}

export interface EstadoCaja {
  readonly abierta: boolean;
  /**
   * ¿La sesión administra la caja —gasto, devolución—? Lo dice el servidor para que la
   * pantalla no le enseñe a la cajera dos paneles que le contestarían 403 (bloque D de la
   * 2.4). No es autorización: cada comando lo vuelve a exigir.
   */
  readonly puedeAdministrar: boolean;
  readonly sesionCajaId: string | null;
  readonly abiertaEn: string | null;
  readonly fondoInicialCentavos: string;
  readonly ventasCentavos: string;
  readonly numeroVentas: number;
  readonly movimientos: readonly MovimientoVisible[];
  readonly efectivoEsperadoCentavos?: string;
  readonly diferenciaCentavos?: string;
  /**
   * EL FONDO POR MONTONES, como se contó al abrir (C.6 de la 2.4). La apertura ya lo
   * guardaba y nadie lo devolvía, así que el aviso de cambio de la cafetería vivía sólo
   * mientras su pestaña siguiera abierta. `null` cuando la sesión se abrió sin desglose
   * —todo quedó en «monedas» por convención—: decir «sin desglose» es más honesto que
   * enseñar como morralla un fondo del que nadie declaró la forma.
   */
  readonly fondoDesglosado?: DesgloseDelFondo;
  /**
   * Sin caja AQUÍ: la que la sucursal tiene abierta en otra terminal, para traerla en vez
   * de chocar con «ya hay una abierta» (`traer.ts`), y si todavía cabe abrir otra.
   */
  readonly enOtraTerminal?: CajaEnOtraTerminal | null;
  readonly puedoAbrir?: boolean;
  /** DP-14 · ronda 2: cuántas cajas caben a la vez. */
  readonly cupoDeCajas?: number;
  /**
   * DP-18 · Las cajas abiertas en OTROS aparatos de la sucursal, con caja aquí o sin ella: la
   * pantalla las enseña siempre (el 11-11 la Caja callaba la de la tableta y parecía cerrada).
   */
  readonly otrasCajas?: readonly CajaEnOtraTerminal[];
  /** DP-18 · Cuántas hay abiertas en la sucursal, contando la de aquí. */
  readonly abiertasEnLaSucursal?: number;
  /** DP-21 · El lugar de caja de la que está abierta en este aparato (1, 2…). */
  readonly lugar?: number | null;
  /** DP-21 · «Caja principal»: el nombre de la caja abierta aquí, que no cambia por el aparato. */
  readonly nombreDeLaCaja?: string;
  /** DP-21 · Los lugares sin abrir, con su nombre: «Abrir Caja 2 aquí». */
  readonly lugaresLibres?: readonly LugarLibre[];
  /**
   * DP-26 · La caja de la sucursal que quedó abierta de un DÍA DE TRABAJO anterior y no cobra hasta
   * su corte (`corte-pendiente.ts`): la de este aparato si la tiene; si no, la más vieja de otro.
   * `null` si no hay ninguna. La pantalla enseña el aviso con esto; el candado lo pone el servidor.
   */
  readonly pendienteDeCorte: CajaPendienteVisible | null;
  /** DP-26 · «HH:MM» local en que empieza el día de trabajo (`hora_cambio_de_dia`). */
  readonly horaCambioDeDia: string;
}

export interface CajaPendienteVisible extends CajaPendiente {
  /** ¿Es la caja de ESTE aparato? Si no, hay que traerla antes de cortarla. */
  readonly enEstaTerminal: boolean;
  /** ¿Quien pregunta puede traerla (la abrió, o es de gerencia)? */
  readonly puedoTraerla: boolean;
}

/** La pendiente que enseñar: la de aquí primero; si no, la más vieja de otro aparato. */
export function cajaPendienteVisible(
  propia: { readonly id: string; readonly abiertaEn: Date; readonly lugar: number | null } | null,
  otras: readonly CajaEnOtraTerminal[],
  ahora: Date,
  regla: ReglaDelDia,
): CajaPendienteVisible | null {
  const deAqui = propia === null ? null : pendienteDeCorte(propia, ahora, regla);
  if (deAqui !== null) return { ...deAqui, enEstaTerminal: true, puedoTraerla: true };
  const ordenadas = [...otras].sort((a, b) => a.abiertaEn.localeCompare(b.abiertaEn));
  for (const otra of ordenadas) {
    const pendiente = pendienteDeCorte(
      { id: otra.sesionCajaId, abiertaEn: new Date(otra.abiertaEn), lugar: otra.lugar },
      ahora,
      regla,
    );
    if (pendiente !== null) {
      return { ...pendiente, enEstaTerminal: false, puedoTraerla: otra.puedoTraerla };
    }
  }
  return null;
}

export type DesgloseDelFondo = {
  readonly monedasCentavos: string;
  readonly chicosCentavos: string;
  readonly grandesCentavos: string;
} | null;

/** Quienes pagan un gasto o devuelven una venta desde la caja (§8.3 de cada giro). */
const ADMINISTRAN = ['gerente', 'administrador', 'dueno'] as const;

export const estadoDeCaja = definirComando<Transaccion, typeof entradaEstadoCaja, EstadoCaja>({
  nombre: 'caja.estado',
  entidad: 'sesion_caja',
  escribe: false,
  roles: [...ROLES],
  paquetes: PAQUETES_MOSTRADOR,
  entrada: entradaEstadoCaja,
  async ejecutar(ctx, entrada) {
    const { organizacionId, terminalId } = ctx.ambito;

    const puedeAdministrar = (ADMINISTRAN as readonly string[]).includes(ctx.ambito.rol);
    const regla = await ctx.paso('leer_regla_del_dia', () =>
      leerReglaDelDia(ctx.tx, organizacionId),
    );
    const vacia: EstadoCaja = {
      pendienteDeCorte: null,
      horaCambioDeDia: regla.horaCambio,
      abierta: false,
      puedeAdministrar,
      sesionCajaId: null,
      abiertaEn: null,
      fondoInicialCentavos: '0',
      ventasCentavos: '0',
      numeroVentas: 0,
      movimientos: [],
    };

    if (terminalId === null) return vacia;

    const sesion = await ctx.paso('cargar_caja', () =>
      repoCaja.sesionAbiertaDeTerminal(ctx.tx, organizacionId, terminalId),
    );
    const { sucursalId } = ctx.ambito;
    if (sesion === null) {
      if (sucursalId === null) return vacia;
      const otras = await ctx.paso('cajas_de_la_sucursal', () =>
        cajasDeLaSucursal(ctx.tx, { ...ctx.ambito, sucursalId }),
      );
      // De las cajas de la sucursal viaja el nombre ya resuelto de cada una, no la lista cruda.
      return {
        ...vacia,
        pendienteDeCorte: cajaPendienteVisible(null, otras.otrasCajas, ctx.ahora, regla),
        enOtraTerminal: otras.enOtraTerminal,
        otrasCajas: otras.otrasCajas,
        abiertasEnLaSucursal: otras.abiertasEnLaSucursal,
        puedoAbrir: otras.puedoAbrir,
        cupoDeCajas: otras.cupoDeCajas,
        lugaresLibres: otras.lugaresLibres,
      };
    }

    const [arqueo, movimientos, fondo] = await Promise.all([
      repoCaja.arqueoDeSesion(ctx.tx, organizacionId, sesion.id),
      repoCaja.movimientosDeCorte(ctx.tx, organizacionId, sesion.id),
      repoCaja.fondoPorMontones(ctx.tx, organizacionId, sesion.id),
    ]);
    const otras =
      sucursalId === null
        ? null
        : await ctx.paso('cajas_de_la_sucursal', () =>
            cajasDeLaSucursal(ctx.tx, { ...ctx.ambito, sucursalId }, sesion.id),
          );

    return {
      abierta: true,
      puedeAdministrar,
      pendienteDeCorte: cajaPendienteVisible(sesion, otras?.otrasCajas ?? [], ctx.ahora, regla),
      horaCambioDeDia: regla.horaCambio,
      sesionCajaId: sesion.id,
      abiertaEn: sesion.abiertaEn.toISOString(),
      fondoInicialCentavos: arqueo.fondoInicialCentavos.toString(),
      ventasCentavos: arqueo.ventasCentavos.toString(),
      numeroVentas: arqueo.numeroVentas,
      ...(entrada.efectivoContadoCentavos === undefined
        ? {}
        : {
            efectivoEsperadoCentavos: arqueo.efectivoEsperadoCentavos.toString(),
            diferenciaCentavos: (
              BigInt(entrada.efectivoContadoCentavos) - arqueo.efectivoEsperadoCentavos
            ).toString(),
          }),
      fondoDesglosado: desgloseDeclarado(fondo),
      lugar: sesion.lugar,
      ...(otras === null
        ? {}
        : {
            otrasCajas: otras.otrasCajas,
            abiertasEnLaSucursal: otras.abiertasEnLaSucursal,
            cupoDeCajas: otras.cupoDeCajas,
            lugaresLibres: otras.lugaresLibres,
            nombreDeLaCaja: nombreDeLaCaja(sesion.lugar, otras.nombresDeCajas, null),
          }),
      movimientos: movimientos.map((m) => ({
        tipo: m.tipo,
        montoCentavos: m.montoCentavos.toString(),
        motivo: m.motivo,
        registradoEn: m.registradoEn.toISOString(),
      })),
    };
  },
});

/**
 * El desglose, si se declaró. Sin desglose la apertura deja todo en «monedas» con chicos y
 * grandes en cero: eso se lee como «sin desglose», no como un fondo entero en morralla.
 */
export function desgloseDeclarado(fondo: {
  readonly monedas: bigint;
  readonly chicos: bigint;
  readonly grandes: bigint;
}): DesgloseDelFondo {
  if (fondo.chicos === 0n && fondo.grandes === 0n) return null;
  return {
    monedasCentavos: fondo.monedas.toString(),
    chicosCentavos: fondo.chicos.toString(),
    grandesCentavos: fondo.grandes.toString(),
  };
}
