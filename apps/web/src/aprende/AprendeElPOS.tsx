'use client';

import { CheckCircle2, GraduationCap, PlayCircle } from 'lucide-react';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { usePOSAuth } from '@/lib/POSAuthContext';

import {
  CLAVE_DE_VISTOS,
  duracionDicha,
  leerVistos,
  NOMBRE_DEL_TEMA,
  rutaDeLaPortada,
  rutaDelVideo,
  VIDEOS_DE_APRENDE,
  type VideoDeAprende,
} from './videos.ts';

/**
 * «APRENDE EL POS» · los diez videos para quien dirige el restaurante (dueño, gerente, administrador).
 *
 * Arriba el reproductor; abajo las tarjetas en el orden sugerido. Los videos se bajan sólo al darles
 * play (`preload="none"` en las tarjetas, `metadata` en el reproductor). Lo «visto» vive en este
 * aparato: es una guía para no perderse, no un control de nadie.
 */
const EVENTO_DE_VISTOS = 'morphiqpos:aprende-vistos';

function suscribirVistos(avisar: () => void): () => void {
  window.addEventListener('storage', avisar);
  window.addEventListener(EVENTO_DE_VISTOS, avisar);
  return () => {
    window.removeEventListener('storage', avisar);
    window.removeEventListener(EVENTO_DE_VISTOS, avisar);
  };
}

function leerCrudo(): string | null {
  try {
    return window.localStorage.getItem(CLAVE_DE_VISTOS);
  } catch {
    return null;
  }
}

export function AprendeElPOS() {
  const { posUser } = usePOSAuth() as { posUser: { rol?: string } | null };
  const [actual, setActual] = useState<VideoDeAprende | null>(null);
  const crudo = useSyncExternalStore(suscribirVistos, leerCrudo, () => null);
  const vistos = useMemo(() => leerVistos(crudo), [crudo]);
  const reproductor = useRef<HTMLDivElement>(null);

  if (posUser?.rol !== 'administrador') {
    return (
      <div className="py-(--espacio-12) text-center text-sm text-texto-sutil">
        <GraduationCap
          className="mx-auto mb-2 size-[calc(var(--altura-control)*1.1)] opacity-40"
          aria-hidden
        />
        <p>«Aprende el POS» es para el dueño y el gerente.</p>
      </div>
    );
  }

  const marcarVisto = (numero: number) => {
    try {
      window.localStorage.setItem(
        CLAVE_DE_VISTOS,
        JSON.stringify([...new Set(vistos).add(numero)]),
      );
      window.dispatchEvent(new Event(EVENTO_DE_VISTOS));
    } catch {
      /* sin almacenamiento local: la pantalla sirve igual */
    }
  };

  const abrir = (video: VideoDeAprende) => {
    setActual(video);
    requestAnimationFrame(() => {
      reproductor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const siguiente =
    actual === null ? undefined : VIDEOS_DE_APRENDE.find((v) => v.numero === actual.numero + 1);
  const pendiente = VIDEOS_DE_APRENDE.find((v) => !vistos.has(v.numero));

  return (
    <div>
      <header className="mb-(--espacio-6)">
        <h1 className="font-heading text-2xl font-bold text-texto">Aprende el POS</h1>
        <p className="mt-1 text-sm text-texto-sutil">
          Videos cortos con las pantallas reales. Llevas {String(vistos.size)} de{' '}
          {String(VIDEOS_DE_APRENDE.length)}.
        </p>
      </header>

      <div ref={reproductor} className="scroll-mt-(--espacio-4)">
        {actual !== null ? (
          <section
            aria-label={`Video ${String(actual.numero)}: ${actual.titulo}`}
            className="mb-(--espacio-6) overflow-hidden rounded-xl border border-borde bg-superficie"
          >
            <video
              key={actual.archivo}
              src={rutaDelVideo(actual)}
              poster={rutaDeLaPortada(actual)}
              controls
              autoPlay
              playsInline
              preload="metadata"
              className="aspect-video max-h-[70vh] w-full bg-texto"
              onEnded={() => {
                marcarVisto(actual.numero);
              }}
            />
            <div className="flex flex-col gap-(--espacio-3) p-(--espacio-4) sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-texto">
                  {String(actual.numero)}. {actual.titulo}
                </h2>
                <p className="mt-1 text-sm text-texto-sutil">{actual.porque}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {!vistos.has(actual.numero) && (
                  <button
                    type="button"
                    onClick={() => {
                      marcarVisto(actual.numero);
                    }}
                    className="min-h-[max(2.75rem,var(--altura-control))] rounded-md border border-borde bg-fondo px-(--espacio-4) text-sm font-medium"
                  >
                    Ya lo vi
                  </button>
                )}
                {siguiente !== undefined && (
                  <button
                    type="button"
                    onClick={() => {
                      abrir(siguiente);
                    }}
                    className="min-h-[max(2.75rem,var(--altura-control))] rounded-md bg-primario px-(--espacio-4) text-sm font-medium text-primario-texto"
                  >
                    Siguiente: {siguiente.titulo}
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : (
          pendiente !== undefined && (
            <button
              type="button"
              onClick={() => {
                abrir(pendiente);
              }}
              className="mb-(--espacio-6) flex min-h-[max(2.75rem,var(--altura-control))] w-full items-center gap-(--espacio-3) rounded-xl border border-primario/40 bg-primario/10 p-(--espacio-4) text-left"
            >
              <PlayCircle
                className="size-[calc(var(--altura-control)*0.9)] shrink-0 text-primario"
                aria-hidden
              />
              <span>
                <span className="block text-sm text-texto-sutil">
                  {vistos.size === 0 ? 'Empieza por aquí' : 'Sigue con'}
                </span>
                <span className="block font-semibold text-texto">
                  {String(pendiente.numero)}. {pendiente.titulo}
                </span>
              </span>
            </button>
          )
        )}
      </div>

      <ul
        className="grid grid-cols-1 gap-(--espacio-4) sm:grid-cols-2 xl:grid-cols-3"
        aria-label="Los videos"
      >
        {VIDEOS_DE_APRENDE.map((video) => {
          const visto = vistos.has(video.numero);
          const enPantalla = actual?.numero === video.numero;
          return (
            <li key={video.archivo}>
              <button
                type="button"
                onClick={() => {
                  abrir(video);
                }}
                aria-current={enPantalla ? 'true' : undefined}
                className={`flex h-full w-full flex-col overflow-hidden rounded-xl border bg-superficie text-left transition-shadow hover:shadow-2 focus-visible:ring-[3px] focus-visible:ring-anillo/60 focus-visible:outline-none ${enPantalla ? 'border-primario' : 'border-borde'}`}
              >
                <span className="relative block aspect-video w-full bg-fondo-sutil">
                  {/* Portada estática de 640 px: next/image no aporta nada y pasaría por su optimizador. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={rutaDeLaPortada(video)}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-texto/80 px-2 py-0.5 text-xs font-medium text-fondo">
                    <PlayCircle className="h-3.5 w-3.5" aria-hidden /> Ver
                  </span>
                  <span className="absolute right-2 bottom-2 rounded bg-texto/80 px-1.5 py-0.5 text-xs font-medium text-fondo tabular-nums">
                    {duracionDicha(video.segundos)}
                  </span>
                </span>
                <span className="flex flex-1 flex-col gap-1 p-(--espacio-4)">
                  <span className="flex items-center justify-between gap-2 text-xs text-texto-sutil">
                    <span>
                      {String(video.numero)} · {NOMBRE_DEL_TEMA[video.tema]}
                    </span>
                    {visto && (
                      <span className="flex items-center gap-1 text-primario">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Visto
                      </span>
                    )}
                  </span>
                  <span className="font-semibold text-texto">{video.titulo}</span>
                  <span className="text-sm text-texto-sutil">{video.porque}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
