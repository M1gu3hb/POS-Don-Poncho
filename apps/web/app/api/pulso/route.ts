import { createHash } from 'node:crypto';

import { ultimaActividadDelNegocio } from '@morphiqpos/app/sesion';
import { ESTADO_HTTP } from '@morphiqpos/contracts';

import { POST as cajaEstado } from '../caja/estado/route';
import { POST as consultar } from '../datos/consultar/route';
import { POST as insumosBajos } from '../inventario/insumos-bajos/route';
import { POST as avisosDeListo } from '../restaurante/avisos-de-listo/route';
import { POST as carritoDeLaMesa } from '../restaurante/carrito-de-la-mesa/route';
import { POST as paraLlevarDelDia } from '../restaurante/para-llevar-del-dia/route';

import {
  MAXIMO_DE_LECTURAS,
  esRutaDelPulso,
  type LecturaContestada,
  type LecturaPedida,
  type PulsoContestado,
  type RutaDelPulso,
} from '~/pulso/contrato';
import { conSesion } from '~/servidor/http';

/**
 * EL PULSO DEL APARATO (DP-35): las lecturas que una pantalla repite, en una sola llamada.
 *
 * No sabe leer nada por su cuenta. Cada lectura se le entrega a SU ruta, con la cookie y las
 * cabeceras de esta petición: los permisos, el recorte de campos y los errores son los de siempre,
 * porque los decide el mismo código. Lo único que añade es la huella: si el texto que salió es el
 * que el aparato ya tiene, contesta «igual» y no lo vuelve a mandar.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RUTAS: Readonly<Record<RutaDelPulso, (peticion: Request) => Promise<Response>>> = {
  '/api/datos/consultar': consultar,
  '/api/caja/estado': cajaEstado,
  '/api/inventario/insumos-bajos': insumosBajos,
  '/api/restaurante/avisos-de-listo': avisosDeListo,
  '/api/restaurante/carrito-de-la-mesa': carritoDeLaMesa,
  '/api/restaurante/para-llevar-del-dia': paraLlevarDelDia,
};

/** De a pocas: un latido no debe llevarse todas las conexiones del pool de la instancia. */
const A_LA_VEZ = 4;
/** Vercel corta una respuesta de más de 4.5 MB. Lo que ya no quepa, el aparato lo pide solo. */
const TOPE_DE_CARACTERES = 2_500_000;

export function POST(peticion: Request): Promise<Response> {
  return conSesion(peticion, async (sesion): Promise<PulsoContestado | Response> => {
    const pedidas = leerPedidas(await peticion.json().catch(() => null));
    if (pedidas === null) {
      return Response.json(
        {
          ok: false,
          error: { codigo: 'ENTRADA_INVALIDA', mensaje: 'El pulso llegó mal escrito.' },
        },
        { status: ESTADO_HTTP.ENTRADA_INVALIDA, headers: { 'cache-control': 'no-store' } },
      );
    }
    const [actividad, lecturas] = await Promise.all([
      ultimaActividadDelNegocio(sesion.organizacionId),
      contestarTodas(peticion, pedidas),
    ]);
    return { actividad, lecturas };
  });
}

function leerPedidas(cuerpo: unknown): readonly LecturaPedida[] | null {
  const lecturas = (cuerpo as { lecturas?: unknown } | null)?.lecturas;
  if (!Array.isArray(lecturas) || lecturas.length === 0 || lecturas.length > MAXIMO_DE_LECTURAS)
    return null;
  const salida: LecturaPedida[] = [];
  for (const lectura of lecturas as readonly unknown[]) {
    const { ruta, cuerpo: texto, huella } = (lectura ?? {}) as Record<string, unknown>;
    if (!esRutaDelPulso(ruta) || typeof texto !== 'string') return null;
    salida.push({ ruta, cuerpo: texto, ...(typeof huella === 'string' ? { huella } : {}) });
  }
  return salida;
}

async function contestarTodas(
  peticion: Request,
  pedidas: readonly LecturaPedida[],
): Promise<readonly LecturaContestada[]> {
  const salida: LecturaContestada[] = pedidas.map(() => ({ tipo: 'aparte' }));
  const pendientes = pedidas.entries();
  let caracteres = 0;
  const trabajar = async (): Promise<void> => {
    for (const [i, pedida] of pendientes) {
      const contestada = await contestar(peticion, pedida);
      if (contestada.tipo === 'completa') {
        if (caracteres + contestada.cuerpo.length > TOPE_DE_CARACTERES) continue;
        caracteres += contestada.cuerpo.length;
      }
      salida[i] = contestada;
    }
  };
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, pedidas.length) }, trabajar));
  return salida;
}

async function contestar(peticion: Request, pedida: LecturaPedida): Promise<LecturaContestada> {
  const cabeceras = new Headers(peticion.headers);
  // La longitud es la de ESTE cuerpo: las rutas la exigen antes de leerlo.
  cabeceras.set('content-length', String(Buffer.byteLength(pedida.cuerpo)));
  cabeceras.delete('idempotency-key');
  try {
    const respuesta = await RUTAS[pedida.ruta](
      new Request(new URL(pedida.ruta, peticion.url), {
        method: 'POST',
        headers: cabeceras,
        body: pedida.cuerpo,
        signal: peticion.signal,
      }),
    );
    const cuerpo = await respuesta.text();
    const huella = huellaDe(cuerpo);
    if (respuesta.status === 200 && huella === pedida.huella) return { tipo: 'igual' };
    return { tipo: 'completa', estado: respuesta.status, cuerpo, huella };
  } catch {
    // La ruta contesta sus propios errores; si aun así algo se escapó, el aparato la pide directa.
    return { tipo: 'aparte' };
  }
}

/** Los comandos estrenan identificador de correlación en cada respuesta: no cuenta como cambio. */
function huellaDe(cuerpo: string): string {
  return createHash('sha256')
    .update(cuerpo.replace(/"correlationId":"[^"]*"/g, ''))
    .digest('base64url')
    .slice(0, 22);
}
