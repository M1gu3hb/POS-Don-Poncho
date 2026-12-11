/**
 * DP-31 · «HAZ EL CORTE DE HOY ANTES DE IRTE» (la regla, sin React).
 *
 * En Don Poncho el corte del sábado se hacía hasta el domingo en la mañana y el del domingo hasta el
 * sábado siguiente (el candado de DP-26 obliga a hacerlo, pero al día siguiente). Un corte que se
 * cuenta al otro día mezcla el efectivo de dos días y lo que se movió en medio, y no cuadra: +$6,758,
 * +$4,033, −$8,508 en las primeras semanas. El aviso aparece en la caja desde una hora de la tarde
 * (17:00 por omisión, `aviso_corte_hora` en la configuración) mientras la caja de HOY siga abierta.
 *
 * Puro: recibe la hora y el instante; la zona es la del negocio.
 */

import { diaDeTrabajo, zonaUsable } from '@morphiqpos/domain/tiempo';

/** La clave en `configuracion.valores`: «HH:MM», hora local desde la que se avisa. */
export const CLAVE_HORA_DEL_AVISO = 'aviso_corte_hora';
export const HORA_DEL_AVISO_POR_OMISION = '17:00';

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** «HH:MM» válida de la configuración, o la de por omisión. */
export function horaDelAviso(valores: unknown): string {
  if (typeof valores !== 'object' || valores === null) return HORA_DEL_AVISO_POR_OMISION;
  const valor = (valores as Record<string, unknown>)[CLAVE_HORA_DEL_AVISO];
  return typeof valor === 'string' && HORA.test(valor.trim())
    ? valor.trim()
    : HORA_DEL_AVISO_POR_OMISION;
}

function minutosDePared(instante: Date, zona: string): number {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const de = (tipo: string): number => Number(partes.find((p) => p.type === tipo)?.value ?? '0');
  return de('hour') * 60 + de('minute');
}

export interface CajaParaElAviso {
  /** Cuándo se abrió la caja que sigue abierta; `null` si no hay caja abierta. */
  readonly abiertaEn: Date | null;
  /** La caja ya es de un día anterior: de eso avisa DP-26, más fuerte. */
  readonly pendienteDeOtroDia: boolean;
  readonly ahora: Date;
  readonly hora: string;
  /** «HH:MM» en que cambia el día de trabajo (DP-26). */
  readonly horaCambio?: string;
  readonly zona?: string;
}

/**
 * ¿Se avisa? Sólo con la caja de HOY abierta y ya pasada la hora. Antes de la hora de cambio del día
 * (la madrugada) también: la caja todavía es «de hoy» y sigue sin cortarse.
 */
export function debeAvisarElCorte(c: CajaParaElAviso): boolean {
  if (c.abiertaEn === null || Number.isNaN(c.abiertaEn.getTime())) return false;
  if (c.pendienteDeOtroDia) return false;
  const opciones = {
    ...(c.zona === undefined ? {} : { zona: c.zona }),
    ...(c.horaCambio === undefined ? {} : { horaCambio: c.horaCambio }),
  };
  if (diaDeTrabajo(c.abiertaEn, opciones) !== diaDeTrabajo(c.ahora, opciones)) return false;
  const m = HORA.exec(c.hora) ?? HORA.exec(HORA_DEL_AVISO_POR_OMISION);
  const desde = m === null ? 17 * 60 : Number(m[1]) * 60 + Number(m[2]);
  const ahora = minutosDePared(c.ahora, zonaUsable(c.zona));
  // Pasada la medianoche (antes del cambio de día) sigue siendo el mismo día de trabajo: se avisa.
  return ahora >= desde || ahora < desdeLaMadrugada(c.horaCambio);
}

function desdeLaMadrugada(horaCambio: string | undefined): number {
  const m = HORA.exec(horaCambio ?? '05:00') ?? HORA.exec('05:00');
  return m === null ? 300 : Number(m[1]) * 60 + Number(m[2]);
}

/** «5:00 pm», como lo dice la gente. */
export function horaEnPalabras(hora: string): string {
  const m = HORA.exec(hora);
  if (m === null) return hora;
  const h = Number(m[1]);
  const sufijo = h < 12 ? 'am' : 'pm';
  const doce = h % 12 === 0 ? 12 : h % 12;
  return `${String(doce)}:${m[2] ?? '00'} ${sufijo}`;
}
