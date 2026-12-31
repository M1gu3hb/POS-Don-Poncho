/**
 * DP-35 · CADA CUÁNTO PREGUNTA UN APARATO. Este archivo es el único que lo decide.
 *
 * ── El problema ────────────────────────────────────────────────────────────
 * Cada pantalla tenía sus propios relojes (de 1.5 a 30 s) y ninguno paraba: una Caja olvidada el
 * domingo seguía preguntando miles de veces por hora hasta el sábado siguiente. Vercel cobra cada
 * pregunta.
 *
 * ── La regla ───────────────────────────────────────────────────────────────
 * Un solo latido por aparato. Va rápido mientras haya trabajo y baja solo cuando no lo hay. «Hay
 * trabajo» es que alguien tocó ESTE aparato o que en el NEGOCIO se registró algo —abrir una mesa,
 * mandar un pedido, cobrar—. No se usa el modo espera (viene apagado, DP-28), ni si hay caja abierta
 * (se cierra al día siguiente), ni un horario fijo (hay días que se sirve hasta las diez).
 *
 * En reposo NO se deja de preguntar: un pedido nuevo se ve en 20 segundos a lo más, aunque nadie
 * toque la pantalla, y desde ahí el aparato vuelve a su paso.
 */

const SEGUNDO = 1_000;
const MINUTO = 60 * SEGUNDO;

/** Cada cuánto quiere cada lectura estar al día mientras se trabaja. */
export const EN_VIVO = {
  /** Las comandas en la pantalla de cocina. */
  cocina: 2_500,
  /** Lo que alguien está esperando: cuentas por cobrar, platillos listos, avisos, carrito. */
  alMomento: 3_000,
  /** El mapa de mesas, las solicitudes, las cajas de los otros aparatos. */
  seguido: 5_000,
  /** Lo que cambia unas cuantas veces al día. */
  tranquilo: 9_000,
  /** El menú y los avisos del tablero. */
  deVezEnCuando: 30_000,
} as const;

/** El latido nunca va más rápido que esto, pida lo que pida una pantalla. */
export const LATIDO_MINIMO = 2_500;
/** Sin lecturas a la vista sólo se mira, sin llamar a nadie, si ya apareció alguna. */
export const LATIDO_SIN_LECTURAS = 3_000;

export const DESCANSA_TRAS = 10 * MINUTO;
export const DUERME_TRAS = 60 * MINUTO;
export const LATIDO_EN_DESCANSO = 10 * SEGUNDO;
export const LATIDO_DORMIDO = 20 * SEGUNDO;
/** Con la ventana escondida sólo sigue lo que avisa desde el fondo (los pedidos para llevar). */
export const LATIDO_ESCONDIDO = 10 * SEGUNDO;
/** Si el servidor no contesta se insiste cada vez más despacio, hasta aquí. */
export const LATIDO_MAXIMO_CON_FALLA = 8 * SEGUNDO;

export type Paso = 'servicio' | 'descanso' | 'dormido';

export function pasoTras(msSinTrabajo: number): Paso {
  if (msSinTrabajo >= DUERME_TRAS) return 'dormido';
  if (msSinTrabajo >= DESCANSA_TRAS) return 'descanso';
  return 'servicio';
}

export interface Situacion {
  readonly msSinTrabajo: number;
  readonly escondida: boolean;
  /** Latidos seguidos que el servidor no contestó. */
  readonly fallas: number;
  /** El `cada` más corto de las lecturas a la vista, o `null` si no hay ninguna. */
  readonly cadaMasCorto: number | null;
}

/** Los milisegundos hasta el siguiente latido. */
export function esperaDelLatido(s: Situacion): number {
  if (s.cadaMasCorto === null) return LATIDO_SIN_LECTURAS;
  const paso = pasoTras(s.msSinTrabajo);
  const base =
    paso === 'dormido'
      ? LATIDO_DORMIDO
      : paso === 'descanso'
        ? LATIDO_EN_DESCANSO
        : s.escondida
          ? LATIDO_ESCONDIDO
          : Math.max(LATIDO_MINIMO, s.cadaMasCorto);
  if (s.fallas === 0) return base;
  return Math.max(base, Math.min(LATIDO_MAXIMO_CON_FALLA, base * 2 ** Math.min(s.fallas, 4)));
}

/**
 * ¿Le toca a esta lectura en este latido?
 *
 * Medio latido de tolerancia junta en una sola llamada lo que vencería un instante después. Una
 * edad negativa es un reloj que se movió hacia atrás: le toca, o se quedaría sin leer.
 */
export function leToca(edadMs: number, cada: number, latido: number): boolean {
  return edadMs < 0 || edadMs >= cada - latido / 2;
}
