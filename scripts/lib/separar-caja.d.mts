/** Los tipos de `separar-caja.mjs` (DP-26), para que el guion y sus pruebas no lean `any`. */

export const ACCION_DE_SEPARAR: string;
export const ZONA_DEL_NEGOCIO: string;
export const MARCA_DE_ENSAYO: string;
export const FIN_DEL_TEXTO: string;
export const TABLAS_QUE_SE_REPARTEN: readonly string[];

export function huellaDelTexto(texto: string): string;
export function uuidLiteral(valor: unknown, nombre: string): string;
export function textoLiteral(valor: unknown): string;
export function diaLiteral(valor: unknown): string;
export function totalesSql(donde: string): string;
export function totalesDelNegocioSql(): string;

export interface DatosDeLaSeparacion {
  readonly organizacionId: string;
  readonly sesionId: string;
  readonly dia: string;
  readonly persona: string;
  readonly ensayo?: boolean;
  readonly correlacion?: string;
}

export function sqlDeLaSeparacion(datos: DatosDeLaSeparacion): {
  readonly sql: string;
  readonly correlacion: string;
};
export function sqlDeAlinearLaAltaDeHoy(datos: {
  readonly organizacionId: string;
  readonly sesionId: string;
  readonly correlacionDeLaSeparacion: string;
  readonly persona: string;
  readonly ensayo?: boolean;
  readonly correlacion?: string;
}): { readonly sql: string; readonly correlacion: string };
export function sqlDelRespaldo(datos: {
  readonly organizacionId: string;
  readonly sesionId: string;
}): string;
export function sqlDeLaVerificacion(datos: {
  readonly organizacionId: string;
  readonly sesionId: string;
  readonly correlacion: string;
}): string;
