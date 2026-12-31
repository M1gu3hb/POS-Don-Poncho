import { onlineManager, type Query, type QueryClient } from '@tanstack/react-query';

import { juntarLecturas, olvidarLote, type ResumenDelLote } from './lote';
import { LATIDO_SIN_LECTURAS, esperaDelLatido, leToca, pasoTras } from './ritmo';

/**
 * DP-35 · EL PULSO DEL APARATO: un solo reloj para todas las lecturas en vivo.
 *
 * Una consulta se mantiene al día declarando `meta: enVivo(EN_VIVO.seguido)` en lugar de
 * `refetchInterval`. En cada latido el pulso relee las que ya vencieron, por el camino normal de
 * React Query (errores, reintentos y cancelaciones iguales), y todas viajan en una llamada.
 */

export interface MetaEnVivo {
  readonly cada: number;
  /** Sigue leyéndose con la ventana escondida: sólo para lo que avisa desde el fondo. */
  readonly enSegundoPlano?: boolean;
}

export function enVivo(
  cada: number,
  opciones: { readonly enSegundoPlano?: boolean } = {},
): { readonly enVivo: MetaEnVivo } {
  return { enVivo: { cada, ...opciones } };
}

interface Lector {
  readonly leer: () => Promise<void>;
  readonly cada: number;
  ultima: number;
  leyendo: boolean;
}
const lectores = new Set<Lector>();

/**
 * Para lo que relee sin ser una consulta de React Query: en vez de su propio `setInterval`, sigue
 * el pulso. La primera lectura va `cada` milisegundos después, como en un intervalo. Devuelve cómo
 * dejar de seguirlo.
 */
export function seguirElPulso(leer: () => Promise<void>, cada: number): () => void {
  const lector: Lector = { leer, cada, ultima: Date.now(), leyendo: false };
  lectores.add(lector);
  return () => {
    lectores.delete(lector);
  };
}

async function releerCon(lector: Lector): Promise<void> {
  lector.leyendo = true;
  try {
    await lector.leer();
  } catch {
    // Quien lee ya dice en su pantalla lo que falló; aquí sólo importa que el reloj siga.
  } finally {
    lector.leyendo = false;
    lector.ultima = Date.now();
  }
}

/** Al despertar se relee todo, menos lo que se acaba de leer. */
const RECIEN_LEIDA_MS = 1_000;

function metaDe(consulta: Query): MetaEnVivo | null {
  // Se mira a cada observador y no `consulta.meta`: dos pantallas pueden compartir la llave, y
  // la que manda es la que más seguido la necesita.
  const metas = consulta.observers
    .filter(({ options }) => options.enabled !== false)
    .map(({ options }) => options.meta?.['enVivo'] as MetaEnVivo | undefined)
    .filter((meta) => meta !== undefined);
  if (metas.length === 0) return null;
  return {
    cada: Math.min(...metas.map((meta) => meta.cada)),
    enSegundoPlano: metas.some((meta) => meta.enSegundoPlano === true),
  };
}

const EN_LA_CAPTURA = { capture: true, passive: true } as const;

interface Lectura {
  readonly de: Query | Lector;
  readonly cada: number;
  readonly ocupada: boolean;
  readonly leidaEn: number;
}

export function crearPulso(cliente: QueryClient): { arrancar: () => void; parar: () => void } {
  let vivo = false;
  let latiendo = false;
  let otraVez = false;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let ultimoTrabajo = 0;
  let ultimoLatido = 0;
  let ultimaActividad: string | null = null;
  let fallas = 0;

  // `performance.now` y no `Date.now`: cambiar la hora del aparato no debe dormirlo ni despertarlo.
  const ahora = (): number => performance.now();
  const escondida = (): boolean => document.visibilityState === 'hidden';

  function lecturas(): Lectura[] {
    const salida: Lectura[] = [];
    for (const consulta of cliente.getQueryCache().getAll()) {
      if (!consulta.isActive()) continue;
      const meta = metaDe(consulta);
      if (meta !== null && (!escondida() || meta.enSegundoPlano === true))
        salida.push({
          de: consulta,
          cada: meta.cada,
          ocupada: consulta.state.fetchStatus !== 'idle',
          leidaEn: Math.max(consulta.state.dataUpdatedAt, consulta.state.errorUpdatedAt),
        });
    }
    if (!escondida())
      for (const lector of lectores)
        salida.push({
          de: lector,
          cada: lector.cada,
          ocupada: lector.leyendo,
          leidaEn: lector.ultima,
        });
    return salida;
  }

  function espera(vistas = lecturas()): number {
    return esperaDelLatido({
      msSinTrabajo: ahora() - ultimoTrabajo,
      escondida: escondida(),
      fallas,
      cadaMasCorto: vistas.length === 0 ? null : Math.min(...vistas.map((l) => l.cada)),
    });
  }

  /**
   * El reloj despierta cada tres segundos a lo más, aunque falte más para el latido: así una
   * pantalla que se acaba de abrir y pide un paso más rápido no espera el reloj de la anterior.
   * Despertar sin que toque no llama a nadie.
   */
  function programar(): void {
    clearTimeout(reloj);
    if (!vivo) return;
    const falta = Math.max(0, ultimoLatido + espera() - ahora());
    reloj = setTimeout(
      () => {
        if (ahora() >= ultimoLatido + espera()) void latir(false);
        else programar();
      },
      Math.min(falta, LATIDO_SIN_LECTURAS),
    );
  }

  async function latir(todas: boolean): Promise<void> {
    if (!vivo) return;
    if (latiendo) {
      otraVez ||= todas;
      return;
    }
    latiendo = true;
    clearTimeout(reloj);
    try {
      const vistas = lecturas();
      const latido = espera(vistas);
      const tocan = new Set<Query | Lector>();
      for (const { de, cada, ocupada, leidaEn } of vistas) {
        if (ocupada) continue;
        const edad = Date.now() - leidaEn;
        if (todas ? edad < 0 || edad >= RECIEN_LEIDA_MS : leToca(edad, cada, latido)) tocan.add(de);
      }
      if (tocan.size > 0 && onlineManager.isOnline()) await releer(tocan);
    } finally {
      latiendo = false;
      ultimoLatido = ahora();
      if (otraVez) {
        otraVez = false;
        void latir(true);
      } else {
        programar();
      }
    }
  }

  async function releer(tocan: ReadonlySet<Query | Lector>): Promise<void> {
    // Sólo se espera la llamada del pulso. Un reintento o una lectura que salió sola siguen por su
    // cuenta —la marca de «ocupada» evita pedirlas dos veces— y no atrasan a las demás.
    const resumen = await juntarLecturas(() => {
      void cliente.refetchQueries(
        { predicate: (consulta) => tocan.has(consulta) },
        { cancelRefetch: false },
      );
      for (const lector of lectores) if (tocan.has(lector)) void releerCon(lector);
    });
    anotar(resumen);
  }

  function anotar({ resultado, actividad, cambio }: ResumenDelLote): void {
    if (resultado === 'nada') return;
    if (resultado === 'falla') {
      fallas += 1;
      return;
    }
    fallas = 0;
    // Si el pulso no sirve no hay cómo saber si se trabaja: mientras tanto no se descansa.
    if (resultado === 'sin-pulso') {
      ultimoTrabajo = ahora();
      return;
    }
    // Si el servidor no supo decir si hay actividad se supone que sí: descansar de más atrasaría
    // un pedido; descansar de menos sólo cuesta unas llamadas.
    const huboActividad =
      actividad === null || (ultimaActividad !== null && actividad !== ultimaActividad);
    ultimaActividad = actividad ?? ultimaActividad;
    if (cambio || huboActividad) ultimoTrabajo = ahora();
  }

  const alTocar = (): void => {
    const descansaba = pasoTras(ahora() - ultimoTrabajo) !== 'servicio';
    ultimoTrabajo = ahora();
    if (descansaba) void latir(true);
  };
  const alTeclear = (evento: KeyboardEvent): void => {
    // Una tecla atorada no es una persona.
    if (!evento.repeat) alTocar();
  };
  const alVolver = (): void => {
    if (escondida()) programar();
    else void latir(true);
  };

  let dejarDeOirLaRed: (() => void) | undefined;
  return {
    arrancar() {
      if (vivo) return;
      vivo = true;
      ultimoTrabajo = ahora();
      ultimoLatido = ahora();
      olvidarLote();
      window.addEventListener('pointerdown', alTocar, EN_LA_CAPTURA);
      window.addEventListener('wheel', alTocar, EN_LA_CAPTURA);
      window.addEventListener('keydown', alTeclear, EN_LA_CAPTURA);
      document.addEventListener('visibilitychange', alVolver);
      dejarDeOirLaRed = onlineManager.subscribe((hayRed) => {
        fallas = 0;
        if (hayRed) void latir(true);
      });
      programar();
    },
    parar() {
      vivo = false;
      clearTimeout(reloj);
      window.removeEventListener('pointerdown', alTocar, EN_LA_CAPTURA);
      window.removeEventListener('wheel', alTocar, EN_LA_CAPTURA);
      window.removeEventListener('keydown', alTeclear, EN_LA_CAPTURA);
      document.removeEventListener('visibilitychange', alVolver);
      dejarDeOirLaRed?.();
    },
  };
}
