/**
 * QA1-8 (DP-13.5) · LA DIFERENCIA DE EFECTIVO DE UN CORTE, sea el que acaba de armar la caja al
 * cerrar (`diferencia_efectivo`, de su arqueo) o el que llega del puente desde Registros
 * (`diferencia_al_cerrar`, la foto que guardó el cierre). Nula si ninguno la trae: un cierre viejo
 * sin la foto no se pinta como «$0.00 de diferencia».
 */
export interface CorteConDiferencia {
  readonly diferencia_efectivo?: number | null;
  readonly diferencia_al_cerrar?: number | null;
}

export function diferenciaDelCorte(corte: CorteConDiferencia | null | undefined): number | null {
  return corte?.diferencia_efectivo ?? corte?.diferencia_al_cerrar ?? null;
}

/**
 * DP-14.6 · El EFECTIVO ESPERADO al cierre, para que el PDF del corte lo traiga. El que acaba de
 * armar la caja lo trae (`efectivo_esperado`); el de Registros no (el puente lo descarta) y se
 * deduce de lo que sí guardó el cierre: lo contado menos la diferencia. Sin ninguno, nulo.
 */
export interface CorteConEsperado extends CorteConDiferencia {
  readonly efectivo_esperado?: number | null;
  readonly efectivo_contado?: number | null;
  /** DP-26 · La foto del esperado que guardó el cierre (`efectivo_esperado_centavos`, del puente). */
  readonly esperado_al_cerrar?: number | null;
  readonly estado?: string | null;
}

export function efectivoEsperadoDelCorte(
  corte: CorteConEsperado | null | undefined,
): number | null {
  if (corte === null || corte === undefined) return null;
  if (typeof corte.efectivo_esperado === 'number') return corte.efectivo_esperado;
  // DP-26 · Lo que guardó el cierre va antes que deducirlo: un corte SIN conteo no tiene
  // diferencia, y deducir «contado − diferencia» lo dejaba en blanco con el esperado guardado.
  if (typeof corte.esperado_al_cerrar === 'number') return corte.esperado_al_cerrar;
  const diferencia = diferenciaDelCorte(corte);
  if (typeof corte.efectivo_contado !== 'number' || diferencia === null) return null;
  return Math.round((corte.efectivo_contado - diferencia) * 100) / 100;
}

/** Un dato del papel: el importe, o un guion si no hay dato (nunca «$0.00» por un nulo). */
export function dineroODato(
  valor: number | null | undefined,
  formato: (pesos: number) => string,
): string {
  return typeof valor === 'number' && Number.isFinite(valor) ? formato(valor) : '—';
}

/**
 * DP-26 · UN CORTE SIN CONTEO: cerrado, con el esperado guardado y SIN diferencia —se guardó lo que
 * debía haber y no se comparó con nada—. Todo cierre con conteo escribe su diferencia (C.4 de la
 * 2.4), y los de antes de la migración 100 tampoco tienen esperado, así que no se confunden. La
 * base exige un `efectivo_contado` en toda caja cerrada (`caja_cerrada_completa`): en éstos es 0, y
 * el papel no debe decir «$0.00 contado», sino que nadie contó.
 */
export function corteSinConteo(corte: CorteConEsperado | null | undefined): boolean {
  if (corte === null || corte === undefined) return false;
  if (corte.estado !== undefined && corte.estado !== null && corte.estado !== 'cerrado') {
    return false;
  }
  return typeof corte.esperado_al_cerrar === 'number' && diferenciaDelCorte(corte) === null;
}

/** Cómo lo dice el papel. */
export const SIN_CONTEO = 'Sin conteo';
