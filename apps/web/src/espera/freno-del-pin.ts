import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * EL FRENO DEL PIN (DP-35).
 *
 * La entrada manda el PIN sola al cuarto dígito y se vacía si no era. Con una tecla atorada eso es
 * un intento detrás de otro, día y noche: la auditoría de diciembre midió 3.5 por segundo. El
 * servidor los rechaza (429), pero cada rechazo se cobra y además gasta los intentos de toda la red
 * del restaurante, que comparten los demás aparatos.
 *
 * Dos frenos: entre un PIN equivocado y el siguiente envío pasa al menos un segundo —lo tecleado no
 * se pierde, sólo espera—, y tras un 429 no se manda nada durante un minuto y la pantalla lo dice.
 * Los límites del servidor no cambian; éste sólo evita insistirle.
 */

export const PAUSA_TRAS_FALLO_MS = 1_000;
export const PAUSA_TRAS_BLOQUEO_MS = 60_000;
const HTTP_DEMASIADOS_INTENTOS = 429;

export interface FrenoDelPin {
  /** Segundos que faltan para poder teclear, o 0. */
  readonly segundos: number;
  /** Se resuelve cuando ya se puede mandar el siguiente intento. */
  readonly turno: () => Promise<void>;
  readonly trasElFallo: (error: unknown) => void;
}

export function pausaTras(error: unknown): number {
  const estado = (error as { estado?: unknown } | null)?.estado;
  return estado === HTTP_DEMASIADOS_INTENTOS ? PAUSA_TRAS_BLOQUEO_MS : PAUSA_TRAS_FALLO_MS;
}

export function useFrenoDelPin(): FrenoDelPin {
  const libreEn = useRef(0);
  const [segundos, setSegundos] = useState(0);

  useEffect(() => {
    if (segundos === 0) return undefined;
    const reloj = setTimeout(() => {
      setSegundos(Math.max(0, Math.ceil((libreEn.current - performance.now()) / 1_000)));
    }, 1_000);
    return () => {
      clearTimeout(reloj);
    };
  }, [segundos]);

  const turno = useCallback(async (): Promise<void> => {
    const falta = libreEn.current - performance.now();
    if (falta > 0) await new Promise((listo) => setTimeout(listo, falta));
  }, []);

  const trasElFallo = useCallback((error: unknown): void => {
    const pausa = pausaTras(error);
    libreEn.current = performance.now() + pausa;
    if (pausa === PAUSA_TRAS_BLOQUEO_MS) setSegundos(pausa / 1_000);
  }, []);

  return { segundos, turno, trasElFallo };
}
