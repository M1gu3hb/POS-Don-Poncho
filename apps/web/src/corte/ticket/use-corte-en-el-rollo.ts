'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { consultarPuente, ErrorApi, invocarComando } from '~/cliente/api';

import type { HojaDelServidor } from '../hoja.ts';
import {
  ajustesDelRollo,
  salioSolo,
  suscribirALaSalida,
  type AjustesDelRollo,
} from './salida-del-rollo.ts';

/**
 * DP-27 · DE DÓNDE SALE EL CORTE DEL ROLLO (cuándo sale solo: `salida-del-rollo.ts`).
 *
 * - El interruptor y el rollo se leen del servidor al cerrar, no de lo que la pantalla leyó al
 *   abrir.
 * - La hoja es UNA lectura de `caja.hoja_del_corte` por sesión, compartida (la misma consulta)
 *   entre quien imprime solo y quien enseña el botón (D1).
 */

export const CLAVE_DE_LOS_AJUSTES_DEL_ROLLO = ['configuracion', 'corte-en-el-rollo'] as const;

/** `undefined` mientras se lee (o si no se pudo leer): entonces no se enseña ni se imprime nada. */
export function useAjustesDelRollo(): AjustesDelRollo | undefined {
  const consulta = useQuery({
    queryKey: CLAVE_DE_LOS_AJUSTES_DEL_ROLLO,
    queryFn: async () => {
      const [configuracion] = await consultarPuente<Readonly<Record<string, unknown>>>(
        'ConfiguracionNegocio',
        { limite: 1 },
      );
      return ajustesDelRollo(configuracion);
    },
    staleTime: 30_000,
  });
  return consulta.data;
}

/**
 * Raíz propia: nadie la invalida al cerrar (Caja invalida `cortes`, `ventas_hoy`…), así que un
 * corte ya leído no se vuelve a pedir mientras la página viva.
 */
export function claveDeLaHoja(sesionCajaId: string) {
  return ['corte-en-el-rollo', 'hoja', sesionCajaId] as const;
}

/** La hoja del corte de esa sesión. Sin reintentos solos: si falla se dice y se reintenta a mano. */
export function useHojaDelRollo(
  sesionCajaId: string,
  leer: boolean,
): UseQueryResult<HojaDelServidor> {
  return useQuery({
    queryKey: claveDeLaHoja(sesionCajaId),
    queryFn: ({ signal }) =>
      invocarComando<HojaDelServidor>('/api/caja/hoja-del-corte', { sesionCajaId }, { signal }),
    enabled: leer,
    retry: false,
    // Un corte cerrado no cambia mientras la pantalla está abierta.
    staleTime: Infinity,
  });
}

export const mensajeDelFallo = (fallo: unknown): string =>
  fallo instanceof ErrorApi ? fallo.message : 'No se pudo leer el corte.';

/** ¿Este corte ya salió solo en esta página? (para decirlo junto al botón). */
export function useSalioSolo(sesionCajaId: string): boolean {
  return useSyncExternalStore(
    suscribirALaSalida,
    () => salioSolo(sesionCajaId),
    () => false,
  );
}
