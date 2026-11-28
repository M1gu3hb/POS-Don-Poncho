/**
 * DP-26 · EL DÍA DE TRABAJO y la caja PENDIENTE DE CORTE.
 *
 * El 22-11 la Caja 1 se abrió, nadie hizo su corte, y el 28-11 se siguió cobrando en ella: las ventas
 * de seis días después se sumaban al corte del domingo y el sistema esperaba $24,408 de efectivo que
 * no estaban en el cajón. El candado: una caja abierta en un día de trabajo ANTERIOR no cobra hasta
 * hacer su corte.
 *
 * El día de trabajo NO es el día del calendario: empieza a la `hora_cambio_de_dia` (05:00 por
 * omisión) en la zona del negocio. Así, un restaurante que cierra a la 01:30 sigue en «su» día, y la
 * caja de anoche no se vuelve «de ayer» a la medianoche mientras todavía cobra la última mesa.
 *
 * Puro (sin reloj, sin red), como `fecha-del-negocio.ts`: la zona se resuelve con `Intl`, que conoce
 * los cambios de horario de cualquier zona. Lo usan el servidor (el candado) y la pantalla (el aviso).
 */

import { ZONA_DEL_NEGOCIO } from './fecha-del-negocio.ts';

/** La clave en `configuracion.valores`: «HH:MM», hora local del negocio. */
export const CLAVE_HORA_CAMBIO_DE_DIA = 'hora_cambio_de_dia';
export const HORA_CAMBIO_DE_DIA_POR_OMISION = '05:00';

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * La zona, si `Intl` la entiende; si no, la del negocio. `organizaciones.zona_horaria` la usa Postgres
 * (`at time zone`), que acepta nombres que `Intl` rechaza con `RangeError`: sin esto, una zona rara
 * rompía el cobro Y el corte, que es justo la salida del candado.
 */
export function zonaUsable(zona: unknown): string {
  if (typeof zona !== 'string' || zona.trim() === '') return ZONA_DEL_NEGOCIO;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zona.trim() });
    return zona.trim();
  } catch {
    return ZONA_DEL_NEGOCIO;
  }
}

/** «HH:MM» válida, o la de por omisión: una configuración rota no debe cerrar la caja de nadie. */
export function horaCambioDeDia(valor: unknown): string {
  return typeof valor === 'string' && HORA.test(valor.trim())
    ? valor.trim()
    : HORA_CAMBIO_DE_DIA_POR_OMISION;
}

/** ¿Es una «HH:MM» que se pueda guardar? (la validación de Configuración → Caja). */
export function esHoraCambioDeDia(valor: unknown): boolean {
  return typeof valor === 'string' && HORA.test(valor);
}

function minutosDe(hora: string): number {
  const m = HORA.exec(hora);
  return m === null ? 0 : Number(m[1]) * 60 + Number(m[2]);
}

/** La fecha y la hora de pared de `instante` en `zona`. */
function deParedEn(instante: Date, zona: string) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const de = (tipo: string): number => Number(partes.find((p) => p.type === tipo)?.value ?? '0');
  return {
    ano: de('year'),
    mes: de('month'),
    dia: de('day'),
    minutos: de('hour') * 60 + de('minute'),
  };
}

function aTexto(ano: number, mes: number, dia: number): string {
  return new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);
}

export interface OpcionesDelDia {
  /** «HH:MM» local en que empieza el día de trabajo. */
  readonly horaCambio?: string;
  readonly zona?: string;
}

/**
 * El día de trabajo de un instante, `AAAA-MM-DD`: el día de calendario local, salvo antes de la hora
 * de cambio, que todavía es el día anterior. Con 05:00, el sábado 04:59 es del viernes; las 05:00,
 * del sábado.
 */
export function diaDeTrabajo(instante: Date, opciones: OpcionesDelDia = {}): string {
  const zona = zonaUsable(opciones.zona);
  const cambio = minutosDe(horaCambioDeDia(opciones.horaCambio));
  const { ano, mes, dia, minutos } = deParedEn(instante, zona);
  return minutos < cambio ? aTexto(ano, mes, dia - 1) : aTexto(ano, mes, dia);
}

/** Una caja abierta en un día de trabajo anterior al de `ahora`. */
export function cajaPendienteDeCorte(
  abiertaEn: Date,
  ahora: Date,
  opciones: OpcionesDelDia = {},
): boolean {
  return diaDeTrabajo(abiertaEn, opciones) < diaDeTrabajo(ahora, opciones);
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;

/** «domingo 22-11»: como lo dice la gente, no `2026-11-22`. */
export function diaEnPalabras(dia: string): string {
  const fecha = new Date(`${dia}T12:00:00Z`);
  return `${DIAS[fecha.getUTCDay()] ?? ''} ${dia.slice(8, 10)}-${dia.slice(5, 7)}`;
}

/** El aviso, en una sola frase, igual en el servidor y en la pantalla. */
export function avisoDeCajaPendiente(nombreDeLaCaja: string, dia: string): string {
  return `La ${nombreDeLaCaja} sigue abierta desde el ${diaEnPalabras(dia)}. Haz su corte antes de cobrar.`;
}
