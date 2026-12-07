/**
 * DP-27 · LAS PIEZAS DEL CORTE EN EL ROLLO: los renglones, los recortes y los pesos. Puro.
 *
 * El papel térmico se gasta todos los días, así que cada renglón cabe en UNA línea: lo largo se
 * recorta con «…» aquí (para que el texto sea el mismo en la prueba y en el papel) y el componente
 * lo vuelve a cuidar con `text-overflow` (la letra no es de ancho fijo). El dinero viaja en
 * centavos enteros y se escribe con `formatear` del dominio: el mismo «$1,212.50» del ticket.
 */
import { centavos as aCentavos, formatear } from '@morphiqpos/domain/dinero';

export type AnchoDelRollo = 58 | 80;

export type ValorDelPapel =
  | { readonly tipo: 'pesos'; readonly centavos: number; readonly conSigno?: boolean }
  | { readonly tipo: 'texto'; readonly texto: string };

export type RenglonDelPapel =
  /** Una venta: folio, mesa (sólo en 80 mm), quién atendió, cómo pagó y su total. */
  | {
      readonly tipo: 'venta';
      readonly folio: string;
      readonly mesa: string | null;
      readonly atendio: string;
      readonly pago: string;
      readonly centavos: number;
    }
  /** Etiqueta a la izquierda, valor a la derecha; `detalle` en medio («4 cuentas», «(sobra)»). */
  | {
      readonly tipo: 'par';
      readonly etiqueta: string;
      readonly detalle?: string;
      readonly valor: ValorDelPapel;
      /** En grande (la DIFERENCIA, el TOTAL). */
      readonly grande?: boolean;
    }
  /** Un renglón de texto solo («se muestran 500 de 612», «y 3 más»). */
  | { readonly tipo: 'linea'; readonly texto: string };

export interface SeccionDelPapel {
  readonly clave:
    | 'ventas'
    | 'por-mesero'
    | 'propinas-por-mesero'
    | 'productos'
    | 'dinero'
    | 'efectivo'
    | 'utilidad'
    | 'por-surtir'
    | 'totales';
  readonly titulo: string | null;
  /** El separador de arriba: grueso antes de los totales, fino en lo demás. */
  readonly separador: 'fino' | 'grueso';
  readonly renglones: readonly RenglonDelPapel[];
}

export interface PapelDelCorte {
  readonly ancho: AnchoDelRollo;
  readonly negocio: string;
  readonly titulo: string;
  readonly folio: string;
  /** «Aparato 32», «Caja 1»… el nombre de la terminal. */
  readonly aparato: string | null;
  /** «Abrió sáb 5 dic 10:39 · Dueño», «Cerró…», «Impreso…». */
  readonly encabezado: readonly string[];
  /** La nota de cierre, ya recortada a dos renglones como máximo. */
  readonly nota: string | null;
  readonly sinConteo: boolean;
  readonly secciones: readonly SeccionDelPapel[];
  readonly pie: readonly string[];
}

/**
 * Lo que cabe, en caracteres, de cada pieza del renglón (Arial gruesa a la letra chica del rollo:
 * 368 puntos útiles en 58 mm y 560 en 80, menos el importe más ancho, «$10,000.00»).
 */
export interface Medidas {
  readonly etiqueta: number;
  readonly atendio: number;
  readonly producto: number;
  readonly quien: number;
  readonly nota: number;
  readonly largoDelFolio: number;
}

export function medidasDelRollo(ancho: AnchoDelRollo): Medidas {
  return ancho === 58
    ? { etiqueta: 22, atendio: 7, producto: 20, quien: 9, nota: 48, largoDelFolio: 9 }
    : { etiqueta: 32, atendio: 12, producto: 32, quien: 16, nota: 72, largoDelFolio: 10 };
}

/** Recorta a `largo` caracteres (contando letras, no bytes: «ñ» y los acentos cuentan uno). */
export function recortar(textoLargo: string, largo: number): string {
  const limpio = textoLargo.replace(/\s+/g, ' ').trim();
  const letras = Array.from(limpio);
  if (letras.length <= largo) return limpio;
  return `${letras
    .slice(0, Math.max(1, largo - 1))
    .join('')
    .trimEnd()}…`;
}

/**
 * Como `recortar`, pero la cuenta del final se queda: «Ventas en efectivo (12)» → «Ventas en e…
 * (12)». Lo que se cuenta importa más que el nombre completo.
 */
export function recortarConCuenta(textoLargo: string, largo: number): string {
  const limpio = textoLargo.replace(/\s+/g, ' ').trim();
  const partes = /^(.*\S) (\(\d[^()]*\))$/.exec(limpio);
  if (partes?.[1] === undefined || partes[2] === undefined || Array.from(limpio).length <= largo) {
    return recortar(limpio, largo);
  }
  const cola = partes[2];
  return `${recortar(partes[1], Math.max(2, largo - Array.from(cola).length - 1))} ${cola}`;
}

/** «$1,212.50», «-$500.00»; con `conSigno`, «+$684.00». Centavos ENTEROS: nada de flotantes. */
export function pesos(centavos: number, conSigno = false): string {
  const escrito = formatear(aCentavos(centavos), 'MXN');
  return conSigno && centavos > 0 ? `+${escrito}` : escrito;
}

export function valorEnTexto(valor: ValorDelPapel): string {
  return valor.tipo === 'texto' ? valor.texto : pesos(valor.centavos, valor.conSigno === true);
}

export const enPesos = (centavos: number, conSigno = false): ValorDelPapel =>
  conSigno ? { tipo: 'pesos', centavos, conSigno } : { tipo: 'pesos', centavos };
export const enTexto = (texto: string): ValorDelPapel => ({ tipo: 'texto', texto });

/** «1 cuenta», «4 cuentas». */
export const cuentas = (n: number): string => `${String(n)} ${n === 1 ? 'cuenta' : 'cuentas'}`;

/** La forma de pago de una venta en tres letras; varias formas, «MIX». */
const PAGO_CORTO: Readonly<Record<string, string>> = {
  efectivo: 'EF',
  tarjeta: 'TAR',
  transferencia: 'TRF',
  fiado: 'FIA',
  credito: 'CRE',
  puntos: 'PTS',
  monedero: 'MON',
  cheque: 'CHQ',
};
export function pagoCorto(pago: string | null): string {
  if (pago === null || pago.trim() === '') return '—';
  const metodos = [...new Set(pago.split(' + ').map((m) => m.trim()))].filter((m) => m !== '');
  if (metodos.length > 1) return 'MIX';
  const unico = metodos[0] ?? '';
  return PAGO_CORTO[unico] ?? recortar(unico.toUpperCase(), 3);
}

/** Lo que se cobra sin mesa, por su canal. */
const SIN_MESA: Readonly<Record<string, string>> = {
  llevar: 'LLV',
  aqui: 'AQUÍ',
  plataforma: 'PLAT',
  anticipado: 'ANT',
};

/** «Mesa 4» → «M4»; «Terraza 2» → «T2»; para llevar, «LLV». Cuatro letras como máximo. */
export function mesaCorta(mesa: string | null, canal: string): string {
  if (canal === 'llevar') return 'LLV';
  if (mesa === null || mesa.trim() === '') return SIN_MESA[canal] ?? '—';
  const limpia = mesa.trim();
  const deMesa = /^mesa\s*(.+)$/i.exec(limpia);
  if (deMesa?.[1] !== undefined) return recortar(`M${deMesa[1].replace(/\s+/g, '')}`, 4);
  const numero = /(\d+)\s*$/.exec(limpia);
  if (numero?.[1] !== undefined) return recortar(`${Array.from(limpia)[0] ?? ''}${numero[1]}`, 4);
  return recortar(limpia, 4);
}

/** «62.5 %», de puntos base (no es dinero: un porcentaje para leer). */
export function porcentajeEnTexto(puntosBase: number): string {
  return `${(puntosBase / 100).toLocaleString('es-MX', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} %`;
}

/** Una sección, o ninguna si no tiene renglones: lo que no hubo no se imprime. */
export const seccion = (
  clave: SeccionDelPapel['clave'],
  titulo: string | null,
  renglones: readonly RenglonDelPapel[],
  separador: SeccionDelPapel['separador'] = 'fino',
): readonly SeccionDelPapel[] =>
  renglones.length === 0 ? [] : [{ clave, titulo, separador, renglones }];

/** Etiqueta y valor; la etiqueta, recortada a lo que cabe (la cuenta del final se queda). */
export const par = (
  m: Medidas,
  etiqueta: string,
  valor: ValorDelPapel,
  extra: { readonly detalle?: string; readonly grande?: boolean } = {},
): RenglonDelPapel => ({
  tipo: 'par',
  etiqueta: recortarConCuenta(etiqueta, m.etiqueta),
  valor,
  ...extra,
});
