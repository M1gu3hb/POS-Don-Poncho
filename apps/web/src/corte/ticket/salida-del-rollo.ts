import { anchoDelPapel, type AnchoDelPapel } from '../../impresion/papel.ts';
import type { PerfilDeImpresion } from '../../impresion/termico/perfil.ts';

/**
 * DP-27 · CUÁNDO SALE EL CORTE EN EL ROLLO, sin React (lo prueba `salida-del-rollo.test.ts`).
 *
 * - El interruptor `imprimir_corte_en_ticket`: sin escribir, APAGADO (D2): para el negocio nada
 *   cambia hasta que el dueño lo encienda (D3). El ancho es el del ticket (D4).
 * - Sale solo, UNA vez, sólo dentro de la app y si el aparato dice que imprime el corte (D5).
 */

export const CLAVE_DEL_INTERRUPTOR = 'imprimir_corte_en_ticket';

export interface AjustesDelRollo {
  readonly encendido: boolean;
  readonly ancho: AnchoDelPapel;
}

/** Lo que guardó el negocio: encendido sólo con `true` (sin escribir o cualquier otra cosa, no). */
export function ajustesDelRollo(
  configuracion: Readonly<Record<string, unknown>> | undefined,
): AjustesDelRollo {
  return {
    encendido: configuracion?.[CLAVE_DEL_INTERRUPTOR] === true,
    ancho: anchoDelPapel(configuracion?.['ancho_papel_ticket']),
  };
}

export type SalidaAlCerrar = 'esperar' | 'sale-solo' | 'con-boton';

/**
 * Al cerrar con el interruptor encendido (D5): dentro de la app y con un aparato que imprime el
 * corte, sale solo; sin la app, o con un aparato que no lo imprime, NO se abre ningún diálogo solo:
 * queda el botón. Mientras se leen los ajustes del aparato, se espera.
 */
export function salidaAlCerrar(
  hayApp: boolean,
  perfil: PerfilDeImpresion | null | undefined,
): SalidaAlCerrar {
  if (!hayApp) return 'con-boton';
  if (perfil === undefined) return 'esperar';
  return perfil?.imprime.corte === true ? 'sale-solo' : 'con-boton';
}

// ── «Ya salió solo»: una vez por corte mientras la página viva ─────────────────

const salieronSolos = new Set<string>();
const oyentes = new Set<() => void>();

export function suscribirALaSalida(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

/** Marca el corte como impreso solo. Devuelve `false` si ya lo estaba: no se imprime dos veces. */
export function tomarLaSalidaSola(sesionCajaId: string): boolean {
  if (salieronSolos.has(sesionCajaId)) return false;
  salieronSolos.add(sesionCajaId);
  for (const oyente of oyentes) oyente();
  return true;
}

export const salioSolo = (sesionCajaId: string): boolean => salieronSolos.has(sesionCajaId);
