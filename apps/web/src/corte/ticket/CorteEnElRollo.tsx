'use client';

import { Button } from '@morphiqpos/ui/primitivas/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@morphiqpos/ui/primitivas/dialog';
import { Aviso, Esqueleto } from '@morphiqpos/ui/sistema';
import { Printer, RotateCcw } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import { printDocument } from '@/lib/print';
import { usePerfilDelAparato } from '~/impresion/use-app';

import { corteEnTicket } from './corte-en-ticket.ts';
import { CorteEnTicket } from './CorteEnTicket.tsx';
import type { AjustesDelRollo } from './salida-del-rollo.ts';
import {
  mensajeDelFallo,
  useAjustesDelRollo,
  useHojaDelRollo,
  useSalioSolo,
} from './use-corte-en-el-rollo.ts';

/**
 * DP-27 · «IMPRIMIR CORTE EN TICKET»: el botón, la vista previa y el «Imprimir» (D5 y D6).
 *
 * Sólo con el interruptor encendido (D3: apagado, no se pinta nada). El botón abre el papel tal
 * como sale (58 u 80 mm) y ahí se imprime; nunca se abre ningún diálogo solo. Si la hoja no se pudo
 * leer, NO hay papel: se dice, con «Reintentar». Si ya salió solo (`CorteEnElRolloAlCerrar`), se
 * dice también, y el botón queda para otra copia.
 */
export interface CorteEnElRolloProps {
  /** La sesión de caja ya cerrada. Sin ella, nada. */
  readonly sesionCajaId: string | null | undefined;
  /** El texto del botón: «Imprimir corte en ticket» al cerrar, «Imprimir en ticket» en Registros. */
  readonly texto?: string;
}

export function CorteEnElRollo({
  sesionCajaId,
  texto = 'Imprimir corte en ticket',
}: CorteEnElRolloProps) {
  const ajustes = useAjustesDelRollo();
  if (ajustes?.encendido !== true || sesionCajaId == null || sesionCajaId === '') return null;
  return <ConElInterruptor sesionCajaId={sesionCajaId} ajustes={ajustes} texto={texto} />;
}

function ConElInterruptor({
  sesionCajaId,
  ajustes,
  texto,
}: {
  readonly sesionCajaId: string;
  readonly ajustes: AjustesDelRollo;
  readonly texto: string;
}) {
  const hoja = useHojaDelRollo(sesionCajaId, true);
  const salioSolo = useSalioSolo(sesionCajaId);
  const { perfil } = usePerfilDelAparato();
  const [viendo, setViendo] = useState(false);
  const [impresoEn, setImpresoEn] = useState(() => new Date());
  const nodo = useRef<HTMLDivElement>(null);

  const papel = useMemo(
    () => (hoja.data === undefined ? null : corteEnTicket(hoja.data, impresoEn, ajustes.ancho)),
    [hoja.data, impresoEn, ajustes.ancho],
  );

  if (hoja.isError) {
    return (
      <Aviso
        tono="peligro"
        titulo="No se pudo armar el corte para la impresora de tickets"
        accion={
          <Button
            variant="outline"
            className="min-h-[max(2.75rem,var(--altura-control))]"
            onClick={() => {
              void hoja.refetch();
            }}
          >
            <RotateCcw aria-hidden="true" />
            Reintentar
          </Button>
        }
      >
        {mensajeDelFallo(hoja.error)} No salió papel. La caja sí se cerró; el corte queda en
        Registros → Cortes.
      </Aviso>
    );
  }

  if (papel === null) {
    return (
      <div role="status" aria-label="Leyendo el corte para el rollo">
        <Esqueleto className="h-(--altura-control) w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-(--espacio-2)">
      {salioSolo ? (
        <p role="status" className="text-sm text-texto-sutil">
          El corte corto se mandó a la impresora de tickets.
        </p>
      ) : null}
      <Button
        variant="outline"
        className="min-h-[max(2.75rem,var(--altura-control))]"
        onClick={() => {
          setImpresoEn(new Date());
          setViendo(true);
        }}
      >
        <Printer aria-hidden="true" />
        {texto}
      </Button>
      <Dialog open={viendo} onOpenChange={setViendo}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Corte {papel.folio} en el rollo</DialogTitle>
            <DialogDescription>
              Así sale en la impresora de tickets ({String(papel.ancho)} mm). El PDF completo sigue
              en Registros → Cortes.
            </DialogDescription>
          </DialogHeader>
          <CorteEnTicket ref={nodo} papel={papel} puntos={perfil?.puntos ?? null} />
          <Button
            size="lg"
            className="min-h-[max(2.75rem,var(--altura-control))]"
            onClick={() => {
              if (nodo.current === null) return;
              printDocument({
                mode: 'thermal',
                title: `Corte ${papel.folio}`,
                objetivo: nodo.current,
              });
            }}
          >
            <Printer aria-hidden="true" />
            Imprimir
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
