'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { printDocument } from '@/lib/print';
import { usePerfilDelAparato } from '~/impresion/use-app';

import { corteEnTicket } from './corte-en-ticket.ts';
import { CorteEnTicket } from './CorteEnTicket.tsx';
import { salidaAlCerrar, tomarLaSalidaSola } from './salida-del-rollo.ts';
import { useAjustesDelRollo, useHojaDelRollo } from './use-corte-en-el-rollo.ts';

/**
 * DP-27 · EL CORTE QUE SALE SOLO EN EL ROLLO, al cerrar la caja (D5). No se ve.
 *
 * Con el interruptor encendido, dentro de la app y con un aparato que imprime el corte, pinta el
 * papel fuera de la pantalla y lo manda UNA vez, por el camino de siempre (`printDocument` con su
 * `objetivo`: el avance y los errores los dice la barra de impresión). Vive en la PÁGINA, no en el
 * diálogo de «Caja cerrada»: cerrar el diálogo no le quita el papel a un trabajo a medias.
 *
 * No espera al PDF ni el PDF a él, y nunca detiene el cierre: la caja ya se cerró cuando se monta.
 * Si la hoja no se puede leer, NO sale papel; lo dice el botón del diálogo (`CorteEnElRollo`).
 */

const FUERA_DE_PANTALLA = { position: 'fixed', left: '-10000px', top: 0, zIndex: -1 } as const;

export function CorteEnElRolloAlCerrar({ sesionCajaId }: { readonly sesionCajaId: string }) {
  const ajustes = useAjustesDelRollo();
  const { app, perfil } = usePerfilDelAparato();
  const salida = ajustes?.encendido === true ? salidaAlCerrar(app !== null, perfil) : 'esperar';
  const saleSolo = salida === 'sale-solo';
  const hoja = useHojaDelRollo(sesionCajaId, saleSolo);
  const [impresoEn] = useState(() => new Date());
  const nodo = useRef<HTMLDivElement>(null);

  const papel = useMemo(
    () =>
      hoja.data === undefined || ajustes === undefined
        ? null
        : corteEnTicket(hoja.data, impresoEn, ajustes.ancho),
    [hoja.data, ajustes, impresoEn],
  );

  useEffect(() => {
    if (!saleSolo || papel === null || nodo.current === null) return;
    if (!tomarLaSalidaSola(sesionCajaId)) return;
    printDocument({ mode: 'thermal', title: `Corte ${papel.folio}`, objetivo: nodo.current });
  }, [saleSolo, papel, sesionCajaId]);

  if (!saleSolo || papel === null) return null;
  return createPortal(
    <div style={FUERA_DE_PANTALLA} aria-hidden="true">
      <CorteEnTicket ref={nodo} papel={papel} puntos={perfil?.puntos ?? null} />
    </div>,
    document.body,
  );
}
