/**
 * DP-26 · La caja que se quedó abierta de un día de trabajo anterior (la pantalla, sin React).
 *
 * El servidor decide: rechaza cobrar si la caja abierta es de un día anterior y manda en
 * `caja.estado` el `pendienteDeCorte` con su aviso ya armado. Aquí sólo se lee ese dato con
 * desconfianza (un servidor de antes no lo manda; la pantalla heredada no tiene tipos) y se dice qué
 * se le ofrece a la persona.
 */

/** Lo que `caja.estado` manda en `pendienteDeCorte`. */
export interface PendienteDeCorte {
  readonly sesionCajaId: string;
  /** «Caja 1». */
  readonly nombreDeLaCaja: string;
  /** El día de trabajo en que abrió, 'AAAA-MM-DD'. */
  readonly dia: string;
  readonly abiertaEn: string;
  /** «La Caja 1 sigue abierta desde el domingo 22-11. Haz su corte antes de cobrar.» */
  readonly aviso: string;
  readonly enEstaTerminal: boolean;
  readonly puedoTraerla: boolean;
}

/** La regla con que el servidor rechaza un cobro (HTTP 422, `datos.regla`). */
export const REGLA_CAJA_PENDIENTE = 'CAJA_PENDIENTE_DE_CORTE';

/** El motivo con que queda el corte sin conteo en la auditoría. */
export const NOTAS_DEL_CORTE_SIN_CONTEO = 'Corte sin conteo';

const texto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** `pendienteDeCorte` de la respuesta de `caja.estado`, o `null` si no viene o viene mal formado. */
export function leerPendienteDeCorte(estado: unknown): PendienteDeCorte | null {
  if (typeof estado !== 'object' || estado === null) return null;
  const crudo = (estado as Record<string, unknown>)['pendienteDeCorte'];
  if (typeof crudo !== 'object' || crudo === null) return null;
  const p = crudo as Record<string, unknown>;
  const sesionCajaId = p['sesionCajaId'];
  const aviso = p['aviso'];
  if (!texto(sesionCajaId) || !texto(aviso)) return null;
  const nombre = p['nombreDeLaCaja'];
  return {
    sesionCajaId,
    nombreDeLaCaja: texto(nombre) ? nombre : 'La caja',
    dia: typeof p['dia'] === 'string' ? p['dia'] : '',
    abiertaEn: typeof p['abiertaEn'] === 'string' ? p['abiertaEn'] : '',
    aviso,
    enEstaTerminal: p['enEstaTerminal'] !== false,
    puedoTraerla: p['puedoTraerla'] === true,
  };
}

/** ¿El fallo es «la caja sigue abierta de un día anterior»? Sirve a un `ErrorApi` y a uno heredado. */
export function esCajaPendienteDeCorte(fallo: unknown): boolean {
  if (typeof fallo !== 'object' || fallo === null) return false;
  const f = fallo as {
    error?: { datos?: Record<string, unknown> };
    datos?: Record<string, unknown>;
  };
  const datos = f.error?.datos ?? f.datos;
  return datos?.['regla'] === REGLA_CAJA_PENDIENTE;
}

/**
 * Qué se ofrece:
 *  · `corte`: la caja es de esta terminal → «Hacer el corte pendiente».
 *  · `traer-y-cortar`: está en otra terminal y se puede traer → primero se trae.
 *  · `avisar`: está en otra terminal y no se puede traer → que la cierre quien la abrió o un gerente.
 */
export type QueSeOfrece = 'corte' | 'traer-y-cortar' | 'avisar';

export function queSeOfrece(p: PendienteDeCorte): QueSeOfrece {
  if (p.enEstaTerminal) return 'corte';
  return p.puedoTraerla ? 'traer-y-cortar' : 'avisar';
}

/** El cuerpo de `caja.cerrar` para el corte sin conteo: el servidor lo permite sólo si está pendiente. */
export function cuerpoDelCorteSinConteo(autorizacion: string): {
  readonly efectivoContadoCentavos: 0;
  readonly sinConteo: true;
  readonly autorizacion: string;
  readonly notas: string;
} {
  return {
    efectivoContadoCentavos: 0,
    sinConteo: true,
    autorizacion,
    notas: NOTAS_DEL_CORTE_SIN_CONTEO,
  };
}

/** La frase cuando nadie de aquí puede cortarla. */
export function fraseSiNoSePuedeTraer(p: Pick<PendienteDeCorte, 'nombreDeLaCaja'>): string {
  return `${p.nombreDeLaCaja} está abierta en otro aparato y no se puede traer a éste: que la cierre quien la abrió o un gerente.`;
}
