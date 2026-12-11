'use client';

import { Button } from '@morphiqpos/ui/primitivas/button';
import { Aviso } from '@morphiqpos/ui/sistema';
import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';

import { debeAvisarElCorte, horaDelAviso, horaEnPalabras } from './aviso-del-corte-del-dia.ts';

/**
 * DP-31 · «HAZ EL CORTE DE HOY ANTES DE IRTE», en la caja.
 *
 * Aparece desde la hora de la tarde configurada (17:00 por omisión) mientras la caja de HOY siga
 * abierta, y explica por qué: si el corte se cuenta mañana, mezcla dos días y no cuadra. «Más tarde»
 * lo esconde media hora; vuelve solo mientras la caja siga abierta. La caja de un día ANTERIOR no
 * es de este aviso: de ésa avisa, más fuerte, `AvisoDeCortePendiente` (DP-26).
 */

const MEDIA_HORA_MS = 30 * 60 * 1000;
const CADA_MINUTO_MS = 60 * 1000;

export function AvisoDelCorteDelDia({
  abiertaEn,
  pendienteDeOtroDia,
  valores,
  alHacerElCorte,
}: {
  /** Cuándo abrió la caja que sigue abierta (texto ISO o fecha); nada si no hay caja. */
  readonly abiertaEn: string | Date | null | undefined;
  readonly pendienteDeOtroDia: boolean;
  /** `configuracion.valores`: de ahí salen la hora del aviso y la del cambio de día. */
  readonly valores: unknown;
  readonly alHacerElCorte: () => void;
}) {
  const [ahora, setAhora] = useState(() => new Date());
  const [escondidoHasta, setEscondidoHasta] = useState(0);

  useEffect(() => {
    const reloj = window.setInterval(() => {
      setAhora(new Date());
    }, CADA_MINUTO_MS);
    return () => {
      window.clearInterval(reloj);
    };
  }, []);

  const hora = horaDelAviso(valores);
  const cambio =
    typeof valores === 'object' && valores !== null
      ? (valores as Record<string, unknown>)['hora_cambio_de_dia']
      : undefined;
  const fecha =
    abiertaEn === null || abiertaEn === undefined || abiertaEn === '' ? null : new Date(abiertaEn);
  const avisa = debeAvisarElCorte({
    abiertaEn: fecha,
    pendienteDeOtroDia,
    ahora,
    hora,
    ...(typeof cambio === 'string' ? { horaCambio: cambio } : {}),
  });
  if (!avisa || ahora.getTime() < escondidoHasta) return null;

  return (
    <Aviso
      tono="atencion"
      icono={<Clock aria-hidden="true" className="size-5" />}
      titulo={
        <span className="font-semibold">
          Ya son más de las {horaEnPalabras(hora)}: haz el corte de hoy antes de irte.
        </span>
      }
      className="w-full"
      accion={
        <div className="flex flex-wrap items-center gap-(--espacio-2)">
          <Button size="lg" onClick={alHacerElCorte}>
            Hacer el corte de hoy
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={() => {
              setEscondidoHasta(Date.now() + MEDIA_HORA_MS);
            }}
          >
            Más tarde
          </Button>
        </div>
      }
    >
      <p>
        Cuenta el efectivo hoy mismo. Si el corte se hace mañana, junta dos días y no cuadra. Antes
        de contar, registra lo que salió del cajón: gastos, retiros y propinas que ya entregaste.
      </p>
    </Aviso>
  );
}
