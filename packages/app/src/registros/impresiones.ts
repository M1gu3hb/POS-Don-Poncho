import 'server-only';

import { PAQUETES_MOSTRADOR } from '@morphiqpos/contracts';
import type { Transaccion } from '@morphiqpos/data';
import type { Rango } from '@morphiqpos/domain/tablero';
import { sql } from 'kysely';
import { z } from 'zod';

import { ORDEN_VENDIDA } from '../caja/corte/consultas.ts';
import { definirComando } from '../definicion.ts';
import { entradaResumenDelPeriodo } from './resumen-del-periodo.ts';

/**
 * DP-30 · ¿DE VERDAD SALEN LOS PAPELES? CADA IMPRESIÓN DEJA SU RESULTADO.
 *
 * Hasta aquí el servidor sólo sabía que alguien PIDIÓ un ticket o una precuenta (se registra antes de
 * mandar el papel, para poner «REIMPRESIÓN»). No sabía si la impresora lo sacó. Ahora, al terminar
 * cada trabajo, la pantalla dice cómo acabó:
 *
 *  - `salio`: la app de Windows o Android entregó el documento completo a la impresora y ésta no
 *    reportó error (sin papel, tapa abierta, desconectada). Es la confirmación más fuerte que da el
 *    aparato: una térmica no avisa «el papel ya cayó».
 *  - `fallo`: la impresora o la app contestaron con un error, o no contestaron a tiempo.
 *  - `sin_confirmar`: salió por el diálogo del navegador. El navegador no dice si la persona le dio
 *    «Imprimir» o «Cancelar», así que sólo se sabe que se abrió.
 *
 * Quién y en qué aparato los pone el envoltorio (la sesión), no la pantalla. Sin migración: vive en la
 * auditoría, como `venta.registrar_impresion`.
 */

export const DOCUMENTOS_IMPRESOS = ['ticket', 'precuenta', 'corte', 'cierre'] as const;
export const CAMINOS_DE_IMPRESION = ['app', 'navegador'] as const;
export const RESULTADOS_DE_IMPRESION = ['salio', 'fallo', 'sin_confirmar'] as const;

export const REGISTRAR_RESULTADO = 'impresion.registrar_resultado';

export const entradaResultadoDeImpresion = z
  .strictObject({
    documento: z.enum(DOCUMENTOS_IMPRESOS),
    camino: z.enum(CAMINOS_DE_IMPRESION),
    resultado: z.enum(RESULTADOS_DE_IMPRESION),
    /** El código de la app cuando falló (`SIN_PAPEL`, `TAPA_ABIERTA`…). */
    codigo: z
      .string()
      .regex(/^[A-Z_]{1,40}$/)
      .nullable(),
    /** Con qué nombre lo ve la persona: «Ticket A-12», «Corte DPC-0102». */
    titulo: z.string().trim().min(1).max(80),
  })
  .refine((e) => (e.resultado === 'fallo') === (e.codigo !== null), {
    path: ['codigo'],
    message: 'Sólo un fallo lleva código.',
  })
  .refine((e) => e.camino === 'app' || e.resultado === 'sin_confirmar', {
    path: ['resultado'],
    message: 'Por el navegador no se puede confirmar ni fallar.',
  });

export const registrarResultadoDeImpresion = definirComando<
  Transaccion,
  typeof entradaResultadoDeImpresion,
  { readonly registrado: true }
>({
  nombre: REGISTRAR_RESULTADO,
  entidad: 'impresion',
  escribe: true,
  // Los que imprimen: los mismos de `venta.registrar_impresion`.
  roles: ['cajero', 'mesero', 'gerente', 'administrador', 'dueno'],
  paquetes: PAQUETES_MOSTRADOR,
  entrada: entradaResultadoDeImpresion,
  // eslint-disable-next-line @typescript-eslint/require-await -- sólo deja el rastro; lo escribe el envoltorio.
  async ejecutar(ctx, entrada) {
    ctx.auditar({
      entidadId: null,
      payload: {
        documento: entrada.documento,
        camino: entrada.camino,
        resultado: entrada.resultado,
        codigo: entrada.codigo,
        titulo: entrada.titulo,
      },
    });
    return { registrado: true };
  },
});

// ── Lo que ve el dueño en Registros ─────────────────────────────────────────

export const entradaImpresiones = entradaResumenDelPeriodo;

export interface RenglonDeImpresiones {
  /** El nombre del aparato («Caja», «Aparato 32»); `null` si la sesión no traía aparato. */
  readonly aparato: string | null;
  readonly documento: (typeof DOCUMENTOS_IMPRESOS)[number];
  /** Quién imprimió; `null` si ya no se sabe. */
  readonly persona: string | null;
  readonly salieron: number;
  readonly fallaron: number;
  readonly sinConfirmar: number;
  /** La última vez, en ISO. */
  readonly ultima: string;
}

export interface FalloDeImpresion {
  readonly codigo: string;
  readonly veces: number;
}

export interface Impresiones {
  readonly desde: string;
  readonly hasta: string;
  readonly renglones: readonly RenglonDeImpresiones[];
  readonly fallos: readonly FalloDeImpresion[];
  /** Las cuentas cobradas del periodo: contra ellas se miden los tickets que salieron. */
  readonly cuentasCobradas: number;
  /** Tickets distintos (por título) que salieron al menos una vez. */
  readonly ticketsQueSalieron: number;
}

const DIA_DE_LA_SALIDA = sql`(a.created_at at time zone og.zona_horaria)::date`;

export async function impresionesEnLaBase(
  tx: Transaccion,
  organizacionId: string,
  rango: Rango,
): Promise<Impresiones> {
  const { rows: renglones } = await sql<{
    readonly aparato: string | null;
    readonly documento: RenglonDeImpresiones['documento'];
    readonly persona: string | null;
    readonly salieron: number;
    readonly fallaron: number;
    readonly sin_confirmar: number;
    readonly ultima: Date;
  }>`
    select t.nombre                                                        as "aparato",
           a.payload->>'documento'                                         as "documento",
           p.nombre                                                        as "persona",
           count(*) filter (where a.payload->>'resultado' = 'salio')::int         as "salieron",
           count(*) filter (where a.payload->>'resultado' = 'fallo')::int         as "fallaron",
           count(*) filter (where a.payload->>'resultado' = 'sin_confirmar')::int as "sin_confirmar",
           max(a.created_at)                                               as "ultima"
      from auditoria a
      join organizaciones og on og.id = a.organizacion_id
      left join terminales t on t.id = a.terminal_id and t.organizacion_id = a.organizacion_id
      left join identidades i on i.id = a.identidad_id
      left join personas p on p.id = i.persona_id
     where a.organizacion_id = ${organizacionId}
       and a.accion = ${REGISTRAR_RESULTADO}
       and ${DIA_DE_LA_SALIDA} between ${rango.desde}::date and ${rango.hasta}::date
     group by t.nombre, a.terminal_id, a.payload->>'documento', p.nombre, a.identidad_id
     order by t.nombre nulls last, a.payload->>'documento', p.nombre nulls last
  `.execute(tx);

  const { rows: fallos } = await sql<{ readonly codigo: string; readonly veces: number }>`
    select coalesce(a.payload->>'codigo', 'DESCONOCIDO') as "codigo", count(*)::int as "veces"
      from auditoria a
      join organizaciones og on og.id = a.organizacion_id
     where a.organizacion_id = ${organizacionId}
       and a.accion = ${REGISTRAR_RESULTADO}
       and a.payload->>'resultado' = 'fallo'
       and ${DIA_DE_LA_SALIDA} between ${rango.desde}::date and ${rango.hasta}::date
     group by 1
     order by 2 desc, 1
  `.execute(tx);

  const { rows: tickets } = await sql<{ readonly cantidad: number }>`
    select count(distinct a.payload->>'titulo')::int as "cantidad"
      from auditoria a
      join organizaciones og on og.id = a.organizacion_id
     where a.organizacion_id = ${organizacionId}
       and a.accion = ${REGISTRAR_RESULTADO}
       and a.payload->>'documento' = 'ticket'
       and a.payload->>'resultado' = 'salio'
       and ${DIA_DE_LA_SALIDA} between ${rango.desde}::date and ${rango.hasta}::date
  `.execute(tx);

  const { rows: cuentas } = await sql<{ readonly cantidad: number }>`
    select count(*)::int as "cantidad"
      from ordenes o
      join organizaciones og on og.id = o.organizacion_id
     where o.organizacion_id = ${organizacionId}
       and ${ORDEN_VENDIDA}
       and (coalesce(o.cobrada_en, o.cerrada_en, o.updated_at) at time zone og.zona_horaria)::date
           between ${rango.desde}::date and ${rango.hasta}::date
  `.execute(tx);

  return {
    desde: rango.desde,
    hasta: rango.hasta,
    renglones: renglones.map((r) => ({
      aparato: r.aparato,
      documento: r.documento,
      persona: r.persona,
      salieron: r.salieron,
      fallaron: r.fallaron,
      sinConfirmar: r.sin_confirmar,
      ultima: new Date(r.ultima).toISOString(),
    })),
    fallos,
    cuentasCobradas: cuentas[0]?.cantidad ?? 0,
    ticketsQueSalieron: tickets[0]?.cantidad ?? 0,
  };
}

export const impresiones = definirComando<Transaccion, typeof entradaImpresiones, Impresiones>({
  nombre: 'registros.impresiones',
  entidad: 'impresion',
  escribe: false,
  // Los tres puestos que ven Registros (como `registros.resumen`).
  roles: ['dueno', 'administrador', 'gerente'],
  paquetes: PAQUETES_MOSTRADOR,
  entrada: entradaImpresiones,
  async ejecutar(ctx, entrada) {
    return ctx.paso('agregar', () =>
      impresionesEnLaBase(ctx.tx, ctx.ambito.organizacionId, {
        desde: entrada.desde,
        hasta: entrada.hasta,
      }),
    );
  },
});
