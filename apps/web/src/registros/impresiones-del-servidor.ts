/**
 * DP-30 · «IMPRESIONES» EN EL NAVEGADOR. Puro.
 *
 * Lo que llega de `registros.impresiones` (renglones por aparato, documento y persona) se agrupa y se
 * dice en palabras. Aquí no se cuenta nada nuevo: sólo se suman los renglones que mandó el servidor.
 */

export type DocumentoImpreso = 'ticket' | 'precuenta' | 'corte' | 'cierre';

export interface RenglonDeImpresiones {
  readonly aparato: string | null;
  readonly documento: DocumentoImpreso;
  readonly persona: string | null;
  readonly salieron: number;
  readonly fallaron: number;
  readonly sinConfirmar: number;
  readonly ultima: string;
}

export interface ImpresionesDelServidor {
  readonly desde: string;
  readonly hasta: string;
  readonly renglones: readonly RenglonDeImpresiones[];
  readonly fallos: readonly { readonly codigo: string; readonly veces: number }[];
  readonly cuentasCobradas: number;
  readonly ticketsQueSalieron: number;
}

export interface Cuenta {
  readonly salieron: number;
  readonly fallaron: number;
  readonly sinConfirmar: number;
}

export interface Grupo {
  /** El aparato o la persona. */
  readonly nombre: string;
  readonly total: Cuenta;
  readonly documentos: readonly (Cuenta & { readonly documento: DocumentoImpreso })[];
}

export type Agrupar = 'aparato' | 'persona';

const ORDEN: readonly DocumentoImpreso[] = ['ticket', 'precuenta', 'corte', 'cierre'];

export const NOMBRE_DEL_DOCUMENTO: Readonly<Record<DocumentoImpreso, string>> = {
  ticket: 'Tickets',
  precuenta: 'Precuentas',
  corte: 'Cortes',
  cierre: 'Cierres del día',
};

const NOMBRE_DEL_FALLO: Readonly<Record<string, string>> = {
  SIN_PAPEL: 'Sin papel',
  TAPA_ABIERTA: 'Tapa abierta',
  DESCONECTADA: 'Impresora desconectada',
  TIEMPO: 'La impresora no respondió',
  SIN_RESPUESTA: 'La impresora no contestó',
  SIN_PERMISO: 'Faltaba el permiso de la impresora',
  SIN_PERFIL: 'El aparato no tenía impresora configurada',
  NO_SOPORTADO: 'El aparato no podía imprimir así',
  CANCELADO: 'Se canceló',
  DESCONOCIDO: 'Error sin detalle',
};

export function nombreDelFallo(codigo: string): string {
  return NOMBRE_DEL_FALLO[codigo] ?? codigo;
}

const sumar = (a: Cuenta, b: Cuenta): Cuenta => ({
  salieron: a.salieron + b.salieron,
  fallaron: a.fallaron + b.fallaron,
  sinConfirmar: a.sinConfirmar + b.sinConfirmar,
});

const CERO: Cuenta = { salieron: 0, fallaron: 0, sinConfirmar: 0 };

/** Por aparato o por persona; cada grupo con sus documentos en el orden de siempre. */
export function agrupar(
  renglones: readonly RenglonDeImpresiones[],
  por: Agrupar,
): readonly Grupo[] {
  const grupos = new Map<string, Map<DocumentoImpreso, Cuenta>>();
  for (const r of renglones) {
    const nombre =
      (por === 'aparato' ? r.aparato : r.persona) ??
      (por === 'aparato' ? 'Sin aparato' : 'Sin nombre');
    const docs = grupos.get(nombre) ?? new Map<DocumentoImpreso, Cuenta>();
    docs.set(r.documento, sumar(docs.get(r.documento) ?? CERO, r));
    grupos.set(nombre, docs);
  }
  return Array.from(grupos, ([nombre, docs]) => {
    const documentos = ORDEN.flatMap((documento) => {
      const cuenta = docs.get(documento);
      return cuenta === undefined ? [] : [{ documento, ...cuenta }];
    });
    return { nombre, documentos, total: documentos.reduce<Cuenta>(sumar, CERO) };
  }).sort((a, b) => b.total.salieron - a.total.salieron || a.nombre.localeCompare(b.nombre, 'es'));
}

/** «12 salieron · 1 falló · 3 sin confirmar». Lo que vale cero no se dice (salvo si todo es cero). */
export function cuentaDicha(cuenta: Cuenta): string {
  const partes = [
    cuenta.salieron > 0
      ? `${String(cuenta.salieron)} ${cuenta.salieron === 1 ? 'salió' : 'salieron'}`
      : '',
    cuenta.fallaron > 0
      ? `${String(cuenta.fallaron)} ${cuenta.fallaron === 1 ? 'falló' : 'fallaron'}`
      : '',
    cuenta.sinConfirmar > 0 ? `${String(cuenta.sinConfirmar)} sin confirmar` : '',
  ].filter((p) => p !== '');
  return partes.length === 0 ? 'Ninguna' : partes.join(' · ');
}

/** «Salió ticket en 12 de 40 cuentas cobradas.» */
export function ticketsContraCuentas(datos: ImpresionesDelServidor): string {
  const { ticketsQueSalieron: tickets, cuentasCobradas: cuentas } = datos;
  if (cuentas === 0) return 'No hubo cuentas cobradas en este periodo.';
  return `Salió ticket en ${String(Math.min(tickets, cuentas))} de ${String(cuentas)} ${cuentas === 1 ? 'cuenta cobrada' : 'cuentas cobradas'}.`;
}
