import { CABECERA_PETICION_PROPIA } from '~/cliente/cabecera-propia';

import {
  MAXIMO_DE_LECTURAS,
  RUTA_DEL_PULSO,
  esRutaDelPulso,
  type LecturaContestada,
  type PulsoContestado,
  type RutaDelPulso,
} from './contrato';

/**
 * DP-35 · VARIAS LECTURAS, UNA SOLA LLAMADA.
 *
 * Mientras el pulso dispara sus lecturas, `enLote` las recoge en vez de dejarlas salir una por una;
 * al terminar salen juntas a `/api/pulso`. Cada pantalla recibe su `Response` de siempre y no se
 * entera. Fuera de un latido `enLote` contesta `null` y la lectura sale directa a su ruta, como
 * siempre: el primer dibujo de una pantalla, la relectura después de cobrar, los reintentos.
 *
 * ── Lo que no cambió no viaja ──────────────────────────────────────────────
 * De cada lectura se guarda el texto recibido y su huella. Si el servidor arma el mismo texto,
 * contesta «igual» y aquí se devuelve el guardado.
 *
 * ── Si el pulso falla ──────────────────────────────────────────────────────
 * Si la ruta contesta algo inservible, o no contesta en diez segundos, cada lectura sale sola a su ruta y el pulso se deja descansar
 * medio minuto: la operación no depende de él. Si no hay red, se rechaza igual que un `fetch`.
 */

const TOPE_DE_ESPERA_MS = 10_000;
const DESCANSO_TRAS_FALLA_MS = 30_000;
const MAXIMO_DE_GUARDADAS = 40;

interface Guardada {
  readonly huella: string;
  readonly cuerpo: string;
}

interface Espera {
  readonly signal: AbortSignal | undefined;
  readonly resolver: (respuesta: Response) => void;
  readonly rechazar: (motivo: unknown) => void;
}

interface Recogida {
  readonly ruta: RutaDelPulso;
  readonly cuerpo: string;
  readonly guardada: Guardada | undefined;
  readonly esperan: Espera[];
}

export interface ResumenDelLote {
  /**
   * `nada`: no hubo lecturas que juntar. `falla`: no hay red o se rechazó la sesión. `sin-pulso`: las
   * lecturas salieron solas a su ruta, y nadie sabe si en el negocio hay actividad.
   */
  readonly resultado: 'nada' | 'bien' | 'falla' | 'sin-pulso';
  readonly actividad: string | null;
  /** Alguna lectura trajo algo distinto de lo que este aparato ya tenía. */
  readonly cambio: boolean;
}

const NADA: ResumenDelLote = { resultado: 'nada', actividad: null, cambio: false };
const SIN_PULSO: ResumenDelLote = { resultado: 'sin-pulso', actividad: null, cambio: false };
const FALLA: ResumenDelLote = { resultado: 'falla', actividad: null, cambio: false };

let recogiendo: Map<string, Recogida> | null = null;
let apagadoHasta = 0;
const guardadas = new Map<string, Guardada>();

/** Olvida lo guardado: al cambiar de persona o de negocio, lo de antes ya no es de nadie. */
export function olvidarLote(): void {
  guardadas.clear();
  apagadoHasta = 0;
}

/** Se suma al lote que se está recogiendo, o `null` si la lectura debe salir sola. */
export function enLote(
  ruta: string,
  cuerpo: string,
  signal?: AbortSignal,
): Promise<Response> | null {
  if (recogiendo === null || !esRutaDelPulso(ruta)) return null;
  const clave = `${ruta} ${cuerpo}`;
  let recogida = recogiendo.get(clave);
  if (recogida === undefined) {
    if (recogiendo.size >= MAXIMO_DE_LECTURAS) return null;
    recogida = { ruta, cuerpo, guardada: guardadas.get(clave), esperan: [] };
    recogiendo.set(clave, recogida);
  }
  const { esperan } = recogida;
  return new Promise<Response>((resolver, rechazar) => {
    esperan.push({ signal, resolver, rechazar });
    signal?.addEventListener(
      'abort',
      () => {
        rechazar(new DOMException('La lectura se canceló.', 'AbortError'));
      },
      { once: true },
    );
  });
}

/**
 * Corre `disparar` recogiendo sus lecturas y las manda juntas. Sólo se recoge lo que sale en ese
 * mismo instante; lo que una lectura pida después de esperar algo sale solo.
 */
export function juntarLecturas(disparar: () => void): Promise<ResumenDelLote> {
  if (Date.now() < apagadoHasta) {
    disparar();
    return Promise.resolve(SIN_PULSO);
  }
  const lote = new Map<string, Recogida>();
  recogiendo = lote;
  try {
    disparar();
  } finally {
    recogiendo = null;
  }
  return lote.size === 0 ? Promise.resolve(NADA) : mandar(lote);
}

async function mandar(lote: ReadonlyMap<string, Recogida>): Promise<ResumenDelLote> {
  const lecturas = [...lote.values()];
  const corte = new AbortController();
  const tope = setTimeout(() => {
    corte.abort();
  }, TOPE_DE_ESPERA_MS);

  let estado: number;
  let texto: string;
  try {
    const respuesta = await fetch(RUTA_DEL_PULSO, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CABECERA_PETICION_PROPIA]: '1' },
      cache: 'no-store',
      credentials: 'same-origin',
      signal: corte.signal,
      body: JSON.stringify({
        lecturas: lecturas.map((l) => ({
          ruta: l.ruta,
          cuerpo: l.cuerpo,
          ...(l.guardada === undefined ? {} : { huella: l.guardada.huella }),
        })),
      }),
    });
    estado = respuesta.status;
    texto = await respuesta.text();
  } catch {
    if (corte.signal.aborted) return sinPulso(lecturas);
    for (const lectura of lecturas)
      for (const espera of lectura.esperan) espera.rechazar(new TypeError('Failed to fetch'));
    return FALLA;
  } finally {
    clearTimeout(tope);
  }

  if (estado === 401 || estado === 403) {
    // La sesión se cerró o se revocó: cada lectura recibe esa misma respuesta, como si la hubiera
    // pedido ella.
    for (const lectura of lecturas) entregar(lectura, estado, texto);
    return FALLA;
  }
  const contestado = estado === 200 ? leerPulso(texto, lecturas.length) : null;
  if (contestado === null) return sinPulso(lecturas);

  let cambio = false;
  for (const [i, lectura] of lecturas.entries()) {
    const contestada = contestado.lecturas[i];
    if (contestada?.tipo === 'igual' && lectura.guardada !== undefined) {
      entregar(lectura, 200, lectura.guardada.cuerpo);
    } else if (contestada?.tipo === 'completa') {
      if (contestada.estado === 200) {
        if (lectura.guardada !== undefined) cambio = true;
        guardar(`${lectura.ruta} ${lectura.cuerpo}`, contestada);
      }
      entregar(lectura, contestada.estado, contestada.cuerpo);
    } else {
      pedirSola(lectura);
    }
  }
  return { resultado: 'bien', actividad: contestado.actividad, cambio };
}

/** El pulso no sirve por ahora: cada lectura sale sola y se le deja descansar un rato. */
function sinPulso(lecturas: readonly Recogida[]): ResumenDelLote {
  apagadoHasta = Date.now() + DESCANSO_TRAS_FALLA_MS;
  for (const lectura of lecturas) pedirSola(lectura);
  return SIN_PULSO;
}

function entregar(lectura: Recogida, estado: number, cuerpo: string): void {
  for (const espera of lectura.esperan)
    espera.resolver(
      new Response(cuerpo, { status: estado, headers: { 'content-type': 'application/json' } }),
    );
}

function pedirSola(lectura: Recogida): void {
  for (const { signal, resolver, rechazar } of lectura.esperan) {
    if (signal?.aborted === true) continue;
    fetch(lectura.ruta, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CABECERA_PETICION_PROPIA]: '1' },
      cache: 'no-store',
      credentials: 'same-origin',
      body: lectura.cuerpo,
      ...(signal === undefined ? {} : { signal }),
    }).then(resolver, rechazar);
  }
}

function guardar(clave: string, { huella, cuerpo }: Guardada): void {
  // Se quita antes de poner: el `Map` queda ordenado por uso y sale primero lo más viejo.
  guardadas.delete(clave);
  guardadas.set(clave, { huella, cuerpo });
  for (const vieja of guardadas.keys()) {
    if (guardadas.size <= MAXIMO_DE_GUARDADAS) break;
    guardadas.delete(vieja);
  }
}

function leerPulso(texto: string, cuantas: number): PulsoContestado | null {
  try {
    const cuerpo = JSON.parse(texto) as { ok?: unknown; datos?: Partial<PulsoContestado> } | null;
    const lecturas: readonly LecturaContestada[] | undefined = cuerpo?.datos?.lecturas;
    if (cuerpo?.ok !== true || !Array.isArray(lecturas) || lecturas.length !== cuantas) return null;
    return { actividad: cuerpo.datos?.actividad ?? null, lecturas };
  } catch {
    return null;
  }
}
