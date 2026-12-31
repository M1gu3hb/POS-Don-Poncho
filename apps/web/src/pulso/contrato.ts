/**
 * DP-35 · LO QUE EL APARATO Y EL SERVIDOR ACUERDAN SOBRE `/api/pulso`.
 *
 * Las lecturas que pueden ir en el pulso, y ninguna más: todas de sólo lectura y todas con su
 * ruta de siempre, que sigue contestando sola si el pulso no está disponible.
 */

export const RUTA_DEL_PULSO = '/api/pulso';

export const RUTAS_DEL_PULSO = [
  '/api/datos/consultar',
  '/api/caja/estado',
  '/api/inventario/insumos-bajos',
  '/api/restaurante/avisos-de-listo',
  '/api/restaurante/carrito-de-la-mesa',
  '/api/restaurante/para-llevar-del-dia',
] as const;

export type RutaDelPulso = (typeof RUTAS_DEL_PULSO)[number];

export function esRutaDelPulso(ruta: unknown): ruta is RutaDelPulso {
  return typeof ruta === 'string' && (RUTAS_DEL_PULSO as readonly string[]).includes(ruta);
}

/** Ninguna pantalla sondea ni la mitad; es un tope, no una meta. */
export const MAXIMO_DE_LECTURAS = 24;

export interface LecturaPedida {
  readonly ruta: RutaDelPulso;
  /** El cuerpo ya escrito como JSON: llega a la ruta letra por letra. */
  readonly cuerpo: string;
  /** La huella de lo último que este aparato recibió para esta misma lectura. */
  readonly huella?: string;
}

export type LecturaContestada =
  /** Nada cambió: el aparato usa lo que ya tiene. */
  | { readonly tipo: 'igual' }
  | {
      readonly tipo: 'completa';
      readonly estado: number;
      readonly cuerpo: string;
      readonly huella: string;
    }
  /** No cupo o falló al armarse: el aparato la pide sola a su ruta. */
  | { readonly tipo: 'aparte' };

export interface PulsoContestado {
  /**
   * El instante de lo último que se registró en el negocio, o `null` si no se pudo saber. Sólo se
   * compara con el anterior: si cambia, hay gente trabajando y nadie descansa.
   */
  readonly actividad: string | null;
  readonly lecturas: readonly LecturaContestada[];
}
