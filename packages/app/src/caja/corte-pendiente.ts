import 'server-only';

import { ErrorDominio, validarEntorno } from '@morphiqpos/contracts';
import type { Transaccion } from '@morphiqpos/data';
import {
  CLAVE_HORA_CAMBIO_DE_DIA,
  avisoDeCajaPendiente,
  cajaPendienteDeCorte,
  diaDeTrabajo,
  horaCambioDeDia,
  ZONA_DEL_NEGOCIO,
  type OpcionesDelDia,
} from '@morphiqpos/domain/tiempo';

import type { ContextoComando } from '../definicion.ts';
import { leerAutorizacion } from '../identidad/supervisor.ts';
import { gastarLaAutorizacion } from '../venta/autorizacion-de-un-uso.ts';
import { nombreDeLaCaja, nombresDeCajasEn } from './lugares.ts';

/**
 * DP-26 · EL CANDADO DEL CORTE PENDIENTE.
 *
 * El 22-11 la Caja 1 de Don Poncho se abrió y nadie hizo su corte; el 28-11 se siguió cobrando en
 * ella y las ventas del sábado se sumaban al corte del domingo. Desde aquí, una caja abierta en un
 * DÍA DE TRABAJO anterior (`domain/tiempo/dia-de-trabajo.ts`: empieza a la `hora_cambio_de_dia`,
 * 05:00 por omisión, en la zona del negocio) NO COBRA hasta hacer su corte.
 *
 * Lo exigen, en el servidor y sin forma de saltarlo desde la pantalla, los dos comandos que meten
 * dinero de un cobro a la caja: `venta.cobrar` (mesa, mostrador, cuenta dividida, para llevar, nota
 * de mostrador: todos cobran por él) y `credito.registrar_pago` en efectivo. NO lo exigen el corte
 * (es la salida), el corte de turno, los retiros, gastos, depósitos ni devoluciones: son lo que hace
 * falta para dejar el cajón cuadrado antes de cortar.
 */

export interface ReglaDelDia extends Required<OpcionesDelDia> {
  /** Los nombres de las cajas por lugar («Caja 1», «Caja principal»…), para decirlo con palabras. */
  readonly nombres: readonly (string | null)[];
}

/** La zona del negocio y su hora de cambio de día, de la base. */
export async function leerReglaDelDia(
  tx: Transaccion,
  organizacionId: string,
): Promise<ReglaDelDia> {
  const [organizacion, configuracion] = await Promise.all([
    tx
      .selectFrom('organizaciones')
      .select('zona_horaria')
      .where('id', '=', organizacionId)
      .executeTakeFirst(),
    tx
      .selectFrom('configuracion')
      .select('valores')
      .where('organizacion_id', '=', organizacionId)
      .executeTakeFirst(),
  ]);
  const valores = (configuracion?.valores ?? null) as Record<string, unknown> | null;
  return {
    zona: organizacion?.zona_horaria ?? ZONA_DEL_NEGOCIO,
    horaCambio: horaCambioDeDia(valores?.[CLAVE_HORA_CAMBIO_DE_DIA]),
    nombres: nombresDeCajasEn(valores),
  };
}

export interface CajaPendiente {
  readonly sesionCajaId: string;
  readonly nombreDeLaCaja: string;
  /** El día de trabajo en que abrió, `AAAA-MM-DD`. */
  readonly dia: string;
  readonly abiertaEn: string;
  /** «La Caja 1 sigue abierta desde el domingo 22-11. Haz su corte antes de cobrar.» */
  readonly aviso: string;
}

/** La caja, si está pendiente de corte a la hora `ahora`; `null` si es del día. */
export function pendienteDeCorte(
  sesion: { readonly id: string; readonly abiertaEn: Date; readonly lugar: number | null },
  ahora: Date,
  regla: ReglaDelDia,
): CajaPendiente | null {
  // Sin una apertura que se pueda leer no hay con qué decidir: no se bloquea (la base la exige).
  const abiertaEn: unknown = sesion.abiertaEn;
  if (!(abiertaEn instanceof Date) || Number.isNaN(abiertaEn.getTime())) return null;
  if (!cajaPendienteDeCorte(sesion.abiertaEn, ahora, regla)) return null;
  const dia = diaDeTrabajo(sesion.abiertaEn, regla);
  const nombre = nombreDeLaCaja(sesion.lugar, regla.nombres, null);
  return {
    sesionCajaId: sesion.id,
    nombreDeLaCaja: nombre,
    dia,
    abiertaEn: sesion.abiertaEn.toISOString(),
    aviso: avisoDeCajaPendiente(nombre, dia),
  };
}

/**
 * El candado: lanza `CAJA_PENDIENTE_DE_CORTE` si la caja con la que se va a cobrar es de un día de
 * trabajo anterior. Se llama DESPUÉS de cargar la caja y ANTES de tocar inventario o folio: el
 * rechazo no gasta nada (y la transacción revierte igual).
 */
export async function exigirCajaDelDia(
  tx: Transaccion,
  organizacionId: string,
  sesion: { readonly id: string; readonly abiertaEn: Date; readonly lugar: number | null },
  ahora: Date,
): Promise<void> {
  const pendiente = pendienteDeCorte(sesion, ahora, await leerReglaDelDia(tx, organizacionId));
  if (pendiente !== null) {
    throw new ErrorDominio('CAJA_PENDIENTE_DE_CORTE', pendiente.aviso, {
      sesionCajaId: pendiente.sesionCajaId,
      dia: pendiente.dia,
      caja: pendiente.nombreDeLaCaja,
    });
  }
}

export interface AvalDelCorteSinConteo {
  readonly autorizadoPor: string;
  readonly autorizadoRol: string;
  /** El nonce de la autorización gastada: va a la auditoría y `gastarLaAutorizacion` lo busca ahí. */
  readonly autorizacion: string;
}

/**
 * EL CORTE SIN CONTEO lo autoriza un gerente, administrador o dueño con su PIN, de un solo uso
 * (`/api/identidad/supervisor` con `para: 'corte_sin_conteo'`), y sólo para una caja pendiente de
 * corte: con la caja del día, se cuenta. El servidor lo exige; la pantalla sólo lo ofrece.
 */
export async function avalarElCorteSinConteo(
  ctx: ContextoComando<Transaccion>,
  sesion: { readonly id: string; readonly abiertaEn: Date; readonly lugar: number | null },
  entrada: {
    readonly efectivoContadoCentavos: number;
    readonly autorizacion?: string | undefined;
    readonly denominaciones?: readonly unknown[] | undefined;
    readonly sueltosCentavos?: number | undefined;
    readonly fondoDejadoCentavos?: number | undefined;
    readonly boteContadoCentavos?: number | undefined;
  },
): Promise<AvalDelCorteSinConteo> {
  const { organizacionId, empleoId } = ctx.ambito;
  if (pendienteDeCorte(sesion, ctx.ahora, await leerReglaDelDia(ctx.tx, organizacionId)) === null) {
    throw new ErrorDominio(
      'TRANSICION_INVALIDA',
      'El corte sin conteo es sólo para una caja que se quedó abierta de otro día. Esta es de hoy: cuenta el efectivo.',
    );
  }
  if (
    entrada.efectivoContadoCentavos !== 0 ||
    (entrada.denominaciones?.length ?? 0) > 0 ||
    (entrada.sueltosCentavos ?? 0) !== 0 ||
    entrada.fondoDejadoCentavos !== undefined ||
    entrada.boteContadoCentavos !== undefined
  ) {
    throw new ErrorDominio(
      'CANTIDAD_INVALIDA',
      'Un corte sin conteo no lleva efectivo contado: si alguien contó, haz el corte normal.',
    );
  }
  if (entrada.autorizacion === undefined) {
    throw new ErrorDominio(
      'PUESTO_NO_OTORGABLE',
      'El corte sin conteo lo autoriza un gerente, administrador o dueño con su PIN.',
    );
  }
  const leida = leerAutorizacion(
    entrada.autorizacion,
    { organizacionId, solicitaEmpleoId: empleoId, para: 'corte_sin_conteo' },
    validarEntorno(process.env).SESSION_SECRET,
    ctx.ahora,
  );
  if (leida === null) {
    throw new ErrorDominio(
      'PUESTO_NO_OTORGABLE',
      'La autorización venció o no es para un corte sin conteo: que quien autoriza teclee su PIN otra vez.',
    );
  }
  await gastarLaAutorizacion(ctx.tx, organizacionId, leida);
  return { autorizadoPor: leida.supervisor, autorizadoRol: leida.rol, autorizacion: leida.n };
}
