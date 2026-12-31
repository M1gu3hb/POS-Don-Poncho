import { useSyncExternalStore } from 'react';

/**
 * DP-35 · ¿HAY ALGUIEN CON EL TELÉFONO EN LA MANO?
 *
 * El portal vuelve a preguntar por la mesa y el carrito mientras se usa. Un teléfono olvidado con
 * la pantalla encendida —o una pestaña abierta en una computadora— no: tras diez minutos sin que
 * nadie lo toque deja de bajar el menú y mira el carrito cada medio minuto; al primer toque se pone
 * al día en ese momento.
 */
export const TELEFONO_QUIETO_TRAS_MS = 10 * 60_000;

let enUso = true;
let reloj: ReturnType<typeof setTimeout> | undefined;
const oyentes = new Set<() => void>();

function poner(valor: boolean): void {
  if (enUso === valor) return;
  enUso = valor;
  for (const avisar of oyentes) avisar();
}

function alUsarse(): void {
  clearTimeout(reloj);
  reloj = setTimeout(() => {
    poner(false);
  }, TELEFONO_QUIETO_TRAS_MS);
  poner(true);
}

const alVerse = (): void => {
  if (document.visibilityState === 'visible') alUsarse();
};

function suscribir(avisar: () => void): () => void {
  if (oyentes.size === 0) {
    for (const gesto of ['pointerdown', 'keydown', 'scroll'])
      window.addEventListener(gesto, alUsarse, { capture: true, passive: true });
    document.addEventListener('visibilitychange', alVerse);
    enUso = true;
    alUsarse();
  }
  oyentes.add(avisar);
  return () => {
    oyentes.delete(avisar);
    if (oyentes.size > 0) return;
    clearTimeout(reloj);
    for (const gesto of ['pointerdown', 'keydown', 'scroll'])
      window.removeEventListener(gesto, alUsarse, true);
    document.removeEventListener('visibilitychange', alVerse);
  };
}

export function useTelefonoEnUso(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => enUso,
    () => true,
  );
}
