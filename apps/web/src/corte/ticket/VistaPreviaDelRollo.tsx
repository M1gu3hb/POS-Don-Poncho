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
import { useRef, type ReactNode } from 'react';

import { printDocument } from '@/lib/print';

import { CorteEnTicket } from './CorteEnTicket.tsx';
import type { PapelDelCorte } from './renglones-del-papel.ts';

/**
 * DP-27 · EL CORTE TAL COMO SALE EN EL ROLLO, y su «Imprimir» (D5 y D6). Lo abre un botón, nunca
 * se abre solo. Mientras se lee la hoja, se dice; si no se pudo leer, NO hay papel ni «Imprimir»:
 * se dice, con «Reintentar».
 */

export interface VistaPreviaDelRolloProps {
  readonly abierta: boolean;
  readonly alCambiar: (abierta: boolean) => void;
  /** `null` mientras se lee la hoja o si no se pudo leer. */
  readonly papel: PapelDelCorte | null;
  /** El motivo, si la hoja no se pudo leer. */
  readonly fallo: string | null;
  readonly reintentar: () => void;
  /** Los puntos del rollo de este aparato (`null` sin perfil: los del ancho del papel). */
  readonly puntos: number | null;
}

export function VistaPreviaDelRollo({
  abierta,
  alCambiar,
  papel,
  fallo,
  reintentar,
  puntos,
}: VistaPreviaDelRolloProps) {
  const nodo = useRef<HTMLDivElement>(null);
  let cuerpo: ReactNode;
  if (fallo !== null) {
    cuerpo = (
      <FalloDelRollo
        motivo={fallo}
        reintentar={reintentar}
        nota="No salió papel. El corte completo sigue en «Ver PDF»."
      />
    );
  } else if (papel === null) {
    cuerpo = (
      <div role="status" aria-label="Leyendo el corte para el rollo">
        <Esqueleto className="h-40 w-full" />
      </div>
    );
  } else {
    cuerpo = (
      <>
        <CorteEnTicket ref={nodo} papel={papel} puntos={puntos} />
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
      </>
    );
  }
  return (
    <Dialog open={abierta} onOpenChange={alCambiar}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {papel === null ? 'El corte en el rollo' : `Corte ${papel.folio} en el rollo`}
          </DialogTitle>
          <DialogDescription>
            {papel === null
              ? 'El corte corto, como sale en la impresora de tickets.'
              : `Así sale en la impresora de tickets (${String(papel.ancho)} mm); el PDF trae el corte completo.`}
          </DialogDescription>
        </DialogHeader>
        {cuerpo}
      </DialogContent>
    </Dialog>
  );
}

const AL_CERRAR = 'No salió papel. La caja sí se cerró; el corte queda en Registros → Cortes.';

/** La hoja no se pudo leer: no hay papel. `nota`: qué sigue (al cerrar, la caja ya se cerró). */
export function FalloDelRollo({
  motivo,
  reintentar,
  nota = AL_CERRAR,
}: {
  readonly motivo: string;
  readonly reintentar: () => void;
  readonly nota?: string;
}) {
  return (
    <Aviso
      tono="peligro"
      titulo="No se pudo armar el corte para la impresora de tickets"
      accion={
        <Button
          variant="outline"
          className="min-h-[max(2.75rem,var(--altura-control))]"
          onClick={reintentar}
        >
          <RotateCcw aria-hidden="true" />
          Reintentar
        </Button>
      }
    >
      {motivo} {nota}
    </Aviso>
  );
}
