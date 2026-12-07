'use client';

import { Button } from '@morphiqpos/ui/primitivas/button';
import { Esqueleto } from '@morphiqpos/ui/sistema';
import { Printer } from 'lucide-react';
import { useMemo, useState } from 'react';

import { usePerfilDelAparato } from '~/impresion/use-app';

import { corteEnTicket } from './corte-en-ticket.ts';
import type { AjustesDelRollo } from './salida-del-rollo.ts';
import {
  mensajeDelFallo,
  useAjustesDelRollo,
  useHojaDelRollo,
  useSalioSolo,
} from './use-corte-en-el-rollo.ts';
import { FalloDelRollo, VistaPreviaDelRollo } from './VistaPreviaDelRollo.tsx';

/**
 * DP-27 · «IMPRIMIR CORTE EN TICKET»: el botón y la vista previa (D5 y D6).
 *
 * Sólo con el interruptor encendido (D3: apagado, no se pinta nada). El botón abre el papel tal
 * como sale (58 u 80 mm) y ahí se imprime; nunca se abre ningún diálogo solo.
 *
 * - **Al cerrar** (`leerLaHoja="al-montar"`): la hoja se lee en cuanto se monta —la MISMA lectura
 *   de `CorteEnElRolloAlCerrar`—; si no se pudo leer, NO hay papel: se dice aquí, con «Reintentar».
 *   Si ya salió solo, también se dice, y el botón queda para otra copia.
 * - **En Registros → Cortes** (`leerLaHoja="al-pulsar"`, una fila por corte): pintar la lista no
 *   lee nada; la hoja de ESE corte se lee al pulsar, y la vista previa dice si se está leyendo o si
 *   falló. Reimprimir nunca sale solo.
 */
export interface CorteEnElRolloProps {
  /** La sesión de caja ya cerrada. Sin ella, nada. */
  readonly sesionCajaId: string | null | undefined;
  /** El texto del botón: «Imprimir corte en ticket» al cerrar, «Imprimir en ticket» en Registros. */
  readonly texto?: string;
  readonly leerLaHoja?: 'al-montar' | 'al-pulsar';
}

export function CorteEnElRollo({
  sesionCajaId,
  texto = 'Imprimir corte en ticket',
  leerLaHoja = 'al-montar',
}: CorteEnElRolloProps) {
  const ajustes = useAjustesDelRollo();
  if (ajustes?.encendido !== true || sesionCajaId == null || sesionCajaId === '') return null;
  return (
    <ConElInterruptor
      sesionCajaId={sesionCajaId}
      ajustes={ajustes}
      texto={texto}
      alMontar={leerLaHoja === 'al-montar'}
    />
  );
}

function ConElInterruptor({
  sesionCajaId,
  ajustes,
  texto,
  alMontar,
}: {
  readonly sesionCajaId: string;
  readonly ajustes: AjustesDelRollo;
  readonly texto: string;
  readonly alMontar: boolean;
}) {
  const [viendo, setViendo] = useState(false);
  const hoja = useHojaDelRollo(sesionCajaId, alMontar || viendo);
  const salioSolo = useSalioSolo(sesionCajaId);
  const { perfil } = usePerfilDelAparato();
  const [impresoEn, setImpresoEn] = useState(() => new Date());

  const papel = useMemo(
    () => (hoja.data === undefined ? null : corteEnTicket(hoja.data, impresoEn, ajustes.ancho)),
    [hoja.data, impresoEn, ajustes.ancho],
  );
  const fallo = hoja.isError ? mensajeDelFallo(hoja.error) : null;
  const reintentar = () => {
    void hoja.refetch();
  };

  if (alMontar && fallo !== null) return <FalloDelRollo motivo={fallo} reintentar={reintentar} />;
  if (alMontar && papel === null) {
    return (
      <div role="status" aria-label="Leyendo el corte para el rollo">
        <Esqueleto className="h-(--altura-control) w-full" />
      </div>
    );
  }

  const boton = (
    <Button
      variant="outline"
      size={alMontar ? 'default' : 'sm'}
      className="min-h-[max(2.75rem,var(--altura-control))]"
      onClick={() => {
        setImpresoEn(new Date());
        setViendo(true);
      }}
    >
      <Printer aria-hidden="true" />
      {texto}
    </Button>
  );
  const vista = (
    <VistaPreviaDelRollo
      abierta={viendo}
      alCambiar={setViendo}
      papel={papel}
      fallo={fallo}
      reintentar={reintentar}
      puntos={perfil?.puntos ?? null}
    />
  );
  if (!alMontar) {
    return (
      <>
        {boton}
        {vista}
      </>
    );
  }
  return (
    <div className="flex flex-col gap-(--espacio-2)">
      {salioSolo ? (
        <p role="status" className="text-sm text-texto-sutil">
          El corte corto se mandó a la impresora de tickets.
        </p>
      ) : null}
      {boton}
      {vista}
    </div>
  );
}
