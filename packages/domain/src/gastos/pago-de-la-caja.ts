import { centavos, formatear } from '../dinero/index.ts';

/**
 * LO QUE SE DICE DEL EFECTIVO QUE SALE DE LA CAJA (DP-21 · Bloque 11 · A11 y H4). Puro.
 *
 * Se queda la regla DP-D115 (un gasto o una compra en efectivo sale del cajón de la caja abierta y,
 * sin caja abierta, no se registra); lo que cambia es que se VE: de qué caja sale, qué hacer si no
 * salió de ahí y un aviso, antes de guardar, si el pago dejaría el efectivo esperado en negativo.
 * Las frases viven aquí para que la Caja, Compras y gastos y sus pruebas digan lo mismo.
 */

export type MetodoDeGasto = 'efectivo' | 'tarjeta' | 'transferencia';

/** «Pagado en efectivo de Caja principal», «Pagado con tarjeta», «Pagado por transferencia». */
export function frasePagado(metodo: string, nombreDeLaCaja: string | null): string {
  if (metodo === 'efectivo') {
    return nombreDeLaCaja === null || nombreDeLaCaja === ''
      ? 'Pagado en efectivo'
      : `Pagado en efectivo de ${nombreDeLaCaja}`;
  }
  if (metodo === 'tarjeta') return 'Pagado con tarjeta';
  if (metodo === 'transferencia') return 'Pagado por transferencia';
  return `Pagado: ${metodo}`;
}

export const SI_NO_SALIO_DE_LA_CAJA =
  '¿No salió de la caja? Regístralo como transferencia o tarjeta';

/** De qué caja sale el efectivo: la de este aparato, o, si no tiene, la única otra abierta. */
export function fraseDeDondeSale(nombreDeLaCaja: string, esDeEsteAparato: boolean): string {
  return esDeEsteAparato
    ? `Sale del cajón de ${nombreDeLaCaja}`
    : `Este aparato no tiene caja propia: sale del cajón de ${nombreDeLaCaja}`;
}

/**
 * El aviso de antes de guardar, o `null` si el efectivo esperado alcanza. Aviso, no bloqueo: quien
 * lo registra puede haber pagado de otro bolsillo.
 */
export function avisoDeEfectivoNegativo(
  esperadoCentavos: bigint,
  montoCentavos: bigint,
): string | null {
  if (esperadoCentavos - montoCentavos >= 0n) return null;
  const hay = esperadoCentavos > 0n ? esperadoCentavos : 0n;
  return `La caja sólo tiene ${formatear(centavos(hay), 'MXN')}. ¿Lo pagaste de la caja? Si no, regístralo con transferencia o tarjeta`;
}

/** El renglón del corte: lo que sacaron los gastos y las compras en efectivo. */
export const RENGLON_DE_COMPRAS_Y_GASTOS = 'Compras y gastos pagados de la caja';

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

/** `2026-12-06` → «sábado 6 de diciembre». Lo que no es un día se devuelve tal cual. */
export function diaLegible(fecha: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(fecha);
  if (partes === null) return fecha;
  const [, anio, mes, dia] = partes;
  const instante = new Date(Date.UTC(Number(anio), Number(mes) - 1, Number(dia)));
  if (Number.isNaN(instante.getTime())) return fecha;
  const nombreDelDia = DIAS[instante.getUTCDay()] ?? '';
  const nombreDelMes = MESES[instante.getUTCMonth()] ?? '';
  return `${nombreDelDia} ${String(instante.getUTCDate())} de ${nombreDelMes}`;
}

/**
 * EL AVISO DE LA CAJA QUE SE QUEDÓ ABIERTA DE OTRO DÍA (DP-29), o `null` si es la de hoy.
 *
 * Un gasto en efectivo lleva la fecha de la caja de la que sale (`fechaDelGastoEnEfectivo`). En la
 * instalación de Don Poncho la caja seguía abierta de un día anterior y Compras y gastos mandaba la fecha de
 * hoy: el servidor lo rechazaba con un párrafo que nadie entendía. Ahora la pantalla no manda fecha
 * en efectivo y, antes de guardar, dice de qué día es la caja y que falta el corte.
 */
export function avisoDeCajaDeOtroDia(fechaDeLaCaja: string, hoy: string): string | null {
  if (fechaDeLaCaja === '' || fechaDeLaCaja === hoy) return null;
  return (
    `La caja sigue abierta desde el ${diaLegible(fechaDeLaCaja)}: lo que pagues en efectivo ` +
    'entra en el corte de ese día. Haz el corte al terminar cada día.'
  );
}
