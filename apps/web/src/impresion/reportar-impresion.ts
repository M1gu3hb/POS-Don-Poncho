/**
 * DP-30 · CÓMO ACABÓ CADA IMPRESIÓN, AL SERVIDOR (`impresion.registrar_resultado`).
 *
 * Al terminar un trabajo la pantalla dice si el papel salió, si falló o si se fue por el diálogo del
 * navegador (que no avisa si la persona imprimió o canceló). Quién y en qué aparato lo pone el
 * servidor con la sesión. El aviso NO detiene la venta ni el papel: si no llega (sin internet) se
 * escribe en la consola y la venta sigue.
 */
import { invocarComando } from '~/cliente/api';

import type { DocumentoTermico } from './copias.ts';
import type { FinDelTrabajo } from './trabajos.ts';

export type CaminoDeImpresion = 'app' | 'navegador';
export type ResultadoDeImpresion = 'salio' | 'fallo' | 'sin_confirmar';

export interface ReporteDeImpresion {
  readonly documento: DocumentoTermico;
  readonly camino: CaminoDeImpresion;
  readonly resultado: ResultadoDeImpresion;
  readonly codigo: string | null;
  readonly titulo: string;
}

const TITULO_MAXIMO = 80;
const CODIGO = /^[A-Z_]{1,40}$/;

/** El título como lo acepta el servidor: sin espacios de más y de 80 letras a lo mucho. */
export function tituloDelReporte(titulo: string): string {
  const limpio = titulo.trim().replace(/\s+/g, ' ');
  return (limpio === '' ? 'Documento' : limpio).slice(0, TITULO_MAXIMO);
}

/**
 * Lo que la app contestó, dicho como resultado. `null` cuando el aparato no imprime ese documento y
 * lo mandó al navegador: ese camino se reporta solo, al abrir el diálogo.
 */
export function resultadoDelFin(
  fin: FinDelTrabajo,
): { readonly resultado: ResultadoDeImpresion; readonly codigo: string | null } | null {
  if (!fin.ok) {
    const codigo = CODIGO.test(fin.fallo.codigo) ? fin.fallo.codigo : 'DESCONOCIDO';
    return { resultado: 'fallo', codigo };
  }
  if (fin.estado === 'navegador') return null;
  return { resultado: 'salio', codigo: null };
}

/**
 * Manda el reporte sin esperar. `clave`: la del trabajo más su resultado, para que un reintento del
 * mismo aviso no cuente doble, pero un trabajo que falló y luego salió deje los dos renglones.
 */
export function reportarImpresion(reporte: ReporteDeImpresion, clave: string): void {
  const cuerpo = { ...reporte, titulo: tituloDelReporte(reporte.titulo) };
  invocarComando<unknown>('/api/impresion/registrar-resultado', cuerpo, {
    idempotencyKey: `${clave}:${reporte.resultado}:${reporte.codigo ?? ''}`.slice(-200),
  }).catch((error: unknown) => {
    // No es crítico para la venta (el papel ya salió o ya falló); se deja constancia en la consola.
    console.error('[impresion] no se pudo registrar cómo acabó la impresión:', error);
  });
}
