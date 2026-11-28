/**
 * «COSTOS AL CAJERO» Y «COMISIÓN DE LA TERMINAL» EN LA PANTALLA (DP-21 · Bloque 20). Puro.
 *
 * Viven en `configuracion.valores` (`mostrar_costos_a_caja`, `comision_terminal_bp`); los guarda el
 * dueño o el administrador con `caja.fijar_ajustes_del_corte`. La comisión se TECLEA en porcentaje
 * («3.6») y viaja en puntos base (360, de 0 a 1000).
 *
 * DP-26 · `hora_cambio_de_dia`: la hora en que cambia el día de trabajo («05:00» por omisión). Una
 * caja abierta antes de esa hora del día anterior queda pendiente de corte; la lee el servidor al
 * cobrar y al decir `caja.estado`, y se guarda con la misma ruta (`horaCambioDeDia`).
 */

/** La hora en que cambia el día si nadie la fijó. */
export const HORA_CAMBIO_DE_DIA_POR_OMISION = '05:00';

/** ¿Es una hora «HH:MM» de reloj de 24 horas? */
export function esHoraDelDia(texto: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(texto);
}

export interface AjustesDelCorteEditables {
  readonly mostrarCostosACaja: boolean;
  /** Lo tecleado: «3.6», o vacío si no hay tasa. */
  readonly comision: string;
  /** DP-26 · «HH:MM» en que cambia el día de trabajo. */
  readonly horaCambioDeDia: string;
}

export interface EntradaDeAjustesDelCorte {
  readonly mostrarCostosACaja: boolean;
  readonly comisionTerminalBp: number | null;
  readonly horaCambioDeDia: string;
}

/** La llave de la consulta: cuelga de `configuracion`, que se refresca al guardar. */
export const CLAVE_DE_LOS_AJUSTES_DEL_CORTE = ['configuracion', 'ajustes_del_corte'] as const;

const TOPE_EN_PUNTOS_BASE = 1_000;

/** 360 puntos base → «3.6»; sin tasa → vacío. */
export function comisionEnTexto(puntosBase: number | null): string {
  if (puntosBase === null) return '';
  const enteros = Math.trunc(puntosBase / 100);
  const resto = puntosBase % 100;
  if (resto === 0) return String(enteros);
  const decimales = String(resto).padStart(2, '0').replace(/0$/, '');
  return `${String(enteros)}.${decimales}`;
}

/** La hora guardada («05:00:00» también se entiende), o la de siempre si falta o no se entiende. */
function horaLeida(valor: unknown): string {
  if (typeof valor !== 'string') return HORA_CAMBIO_DE_DIA_POR_OMISION;
  const hora = valor.slice(0, 5);
  return esHoraDelDia(hora) ? hora : HORA_CAMBIO_DE_DIA_POR_OMISION;
}

/** Lo que dice la configuración; lo que falte o no se entienda: el cajero no ve costos y no hay tasa. */
export function ajustesDelCorteLeidos(
  configuracion:
    | {
        readonly mostrar_costos_a_caja?: unknown;
        readonly comision_terminal_bp?: unknown;
        readonly hora_cambio_de_dia?: unknown;
      }
    | undefined
    | null,
): AjustesDelCorteEditables {
  const tasa = configuracion?.comision_terminal_bp;
  const valida =
    typeof tasa === 'number' && Number.isInteger(tasa) && tasa >= 0 && tasa <= TOPE_EN_PUNTOS_BASE;
  return {
    mostrarCostosACaja: configuracion?.mostrar_costos_a_caja === true,
    comision: comisionEnTexto(valida ? tasa : null),
    horaCambioDeDia: horaLeida(configuracion?.hora_cambio_de_dia),
  };
}

/** Sólo dígitos y un punto con hasta dos decimales: lo demás no entra al campo. */
export function comisionTecleada(texto: string): string {
  const limpio = texto.replace(',', '.').replace(/[^0-9.]/g, '');
  const [enteros = '', ...resto] = limpio.split('.');
  const decimales = resto.join('').slice(0, 2);
  const conEnteros = enteros.slice(0, 2);
  return resto.length === 0 ? conEnteros : `${conEnteros}.${decimales}`;
}

export function ajustesDelCorteIguales(
  a: AjustesDelCorteEditables,
  b: AjustesDelCorteEditables,
): boolean {
  return (
    a.mostrarCostosACaja === b.mostrarCostosACaja &&
    a.comision === b.comision &&
    a.horaCambioDeDia === b.horaCambioDeDia
  );
}

/** Lo que viaja al comando, o el motivo por el que todavía no se puede guardar. */
export function entradaDeLosAjustesDelCorte(
  a: AjustesDelCorteEditables,
):
  | { readonly ok: true; readonly entrada: EntradaDeAjustesDelCorte }
  | { readonly ok: false; readonly mensaje: string } {
  const texto = a.comision.trim();
  if (!esHoraDelDia(a.horaCambioDeDia)) {
    return { ok: false, mensaje: 'La hora en que cambia el día va como 05:00.' };
  }
  if (texto === '') {
    return {
      ok: true,
      entrada: {
        mostrarCostosACaja: a.mostrarCostosACaja,
        comisionTerminalBp: null,
        horaCambioDeDia: a.horaCambioDeDia,
      },
    };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) {
    return { ok: false, mensaje: 'La comisión es un porcentaje, como 3.6.' };
  }
  const puntosBase = Math.round(Number(texto) * 100);
  if (puntosBase > TOPE_EN_PUNTOS_BASE) {
    return { ok: false, mensaje: 'La comisión de la terminal va de 0 % a 10 %.' };
  }
  return {
    ok: true,
    entrada: {
      mostrarCostosACaja: a.mostrarCostosACaja,
      comisionTerminalBp: puntosBase,
      horaCambioDeDia: a.horaCambioDeDia,
    },
  };
}
