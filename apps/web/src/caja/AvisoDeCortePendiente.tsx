'use client';

import { Button } from '@morphiqpos/ui/primitivas/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@morphiqpos/ui/primitivas/dialog';
import { Aviso } from '@morphiqpos/ui/sistema';
import { CircleCheckBig, TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { invocarComando } from '~/cliente/api';
import { PinDeSupervisor } from '~/venta/PinDeSupervisor';

import {
  cuerpoDelCorteSinConteo,
  fraseSiNoSePuedeTraer,
  queSeOfrece,
  type PendienteDeCorte,
} from './corte-pendiente.ts';

/**
 * DP-26 · LA CAJA QUE SIGUE ABIERTA DE UN DÍA ANTERIOR.
 *
 * Una caja se quedó abierta el domingo y el sábado se siguió cobrando en ella: el corte de dos
 * semanas no sirve para nada. Ahora el servidor se niega a cobrar con una caja de un día de trabajo
 * anterior, y esta pantalla lo dice GRANDE —ocupa el ancho, blancos de 44 px— en todo lugar donde
 * alguien cobra o manda: la caja heredada, la pantalla nueva, su cobro y el tablero.
 *
 * ── La pantalla ofrece; el servidor decide ──────────────────────────────────
 * «Hacer el corte pendiente» abre el corte NORMAL, con conteo. «Corte sin conteo» pide el PIN de un
 * gerente, administrador o dueño (`para: 'corte_sin_conteo'`) y manda `caja.cerrar` con
 * `sinConteo`; el servidor sólo lo permite si esa caja está pendiente. Ningún botón de aquí se salta
 * una regla: si el servidor la niega, se dice su motivo.
 *
 * Si la caja está en otro aparato y se puede traer, el botón principal primero la trae
 * (`caja.traer`) y luego abre el corte. Si no se puede traer, no hay botones de corte: que la cierre
 * quien la abrió o un gerente.
 *
 * `terminado` es del padre (la pantalla se vuelve a pintar cuando el corte hecho quita el
 * pendiente): entonces sólo ofrece «Abrir la caja de hoy».
 */

export interface AvisoDeCortePendienteProps {
  /** Lo que `caja.estado` dice; `null` si no hay (el aviso no se pinta, salvo `mensajeDeRespaldo`). */
  readonly pendiente: PendienteDeCorte | null;
  /**
   * Un cobro acaba de ser rechazado con `CAJA_PENDIENTE_DE_CORTE` y `caja.estado` todavía no
   * trae el pendiente: se dice la frase del servidor, con el corte con conteo.
   */
  readonly mensajeDeRespaldo?: string | null;
  /** El corte (con o sin conteo) ya se hizo: lo que sigue es abrir la caja de hoy. */
  readonly terminado?: boolean;
  /** Abre el corte con conteo. `recienTraida`: la caja se trajo a este aparato un instante antes. */
  readonly alHacerElCorte: (contexto: { readonly recienTraida: boolean }) => void;
  /** Tras traer la caja o hacer el corte sin conteo: quien pinta vuelve a leer el estado. */
  readonly alCambiarElEstado?: () => void | Promise<void>;
  /** Terminó el corte sin conteo. */
  readonly alTerminarSinConteo?: () => void;
  /** «Abrir la caja de hoy»: el flujo de apertura que ya existe. */
  readonly alAbrirLaCajaDeHoy?: () => void;
  readonly className?: string;
}

function mensajeDe(fallo: unknown, porDefecto: string): string {
  return fallo instanceof Error && fallo.message !== '' ? fallo.message : porDefecto;
}

export function AvisoDeCortePendiente({
  pendiente,
  mensajeDeRespaldo = null,
  terminado = false,
  alHacerElCorte,
  alCambiarElEstado,
  alTerminarSinConteo,
  alAbrirLaCajaDeHoy,
  className,
}: AvisoDeCortePendienteProps) {
  const [trayendo, setTrayendo] = useState(false);
  const [sinConteoAbierto, setSinConteoAbierto] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  if (terminado) {
    return (
      <Aviso
        tono="exito"
        icono={
          <CircleCheckBig aria-hidden="true" className="size-[calc(var(--altura-control)*0.55)]" />
        }
        titulo="El corte pendiente quedó hecho."
        className={className}
        accion={
          alAbrirLaCajaDeHoy === undefined ? null : (
            <Button
              size="lg"
              className="min-h-[max(2.75rem,var(--altura-control))]"
              onClick={alAbrirLaCajaDeHoy}
            >
              Abrir la caja de hoy
            </Button>
          )
        }
      >
        Ya puedes abrir la caja de hoy y cobrar.
      </Aviso>
    );
  }

  if (pendiente === null && (mensajeDeRespaldo === null || mensajeDeRespaldo === '')) return null;

  const oferta = pendiente === null ? 'corte' : queSeOfrece(pendiente);
  const texto = pendiente?.aviso ?? mensajeDeRespaldo ?? '';

  async function hacerElCorte(): Promise<void> {
    setFallo(null);
    if (pendiente !== null && oferta === 'traer-y-cortar') {
      setTrayendo(true);
      try {
        await invocarComando('/api/caja/traer', { sesionCajaId: pendiente.sesionCajaId });
        await alCambiarElEstado?.();
      } catch (error: unknown) {
        setFallo(mensajeDe(error, 'No se pudo traer la caja a este aparato.'));
        return;
      } finally {
        setTrayendo(false);
      }
      alHacerElCorte({ recienTraida: true });
      return;
    }
    alHacerElCorte({ recienTraida: false });
  }

  async function cortarSinConteo(token: string): Promise<void> {
    setCerrando(true);
    setFallo(null);
    try {
      await invocarComando('/api/caja/cerrar', cuerpoDelCorteSinConteo(token));
      setSinConteoAbierto(false);
      await alCambiarElEstado?.();
      alTerminarSinConteo?.();
    } catch (error: unknown) {
      setFallo(mensajeDe(error, 'No se pudo hacer el corte sin conteo.'));
    } finally {
      setCerrando(false);
    }
  }

  const sePuedeCortar = oferta !== 'avisar';
  // El corte sin conteo necesita saber de qué caja se habla: sin el pendiente del servidor, no se ofrece.
  const sePuedeSinConteo = sePuedeCortar && pendiente !== null && oferta === 'corte';

  return (
    <>
      <Aviso
        tono="peligro"
        anuncio="alerta"
        icono={
          <TriangleAlert aria-hidden="true" className="size-[calc(var(--altura-control)*0.65)]" />
        }
        titulo={<span className="text-lg font-bold md:text-xl">{texto}</span>}
        className={`w-full ${className ?? ''}`}
        accion={
          sePuedeCortar ? (
            <div className="flex flex-wrap items-center gap-(--espacio-2)">
              <Button
                size="lg"
                className="min-h-[max(2.75rem,var(--altura-control))]"
                cargando={trayendo}
                disabled={trayendo}
                onClick={() => {
                  void hacerElCorte();
                }}
              >
                Hacer el corte pendiente
              </Button>
              {sePuedeSinConteo ? (
                <Button
                  size="lg"
                  variant="outline"
                  className="min-h-[max(2.75rem,var(--altura-control))]"
                  disabled={trayendo}
                  onClick={() => {
                    setFallo(null);
                    setSinConteoAbierto(true);
                  }}
                >
                  Corte sin conteo
                </Button>
              ) : null}
            </div>
          ) : null
        }
      >
        {oferta === 'avisar' && pendiente !== null ? (
          <p>{fraseSiNoSePuedeTraer(pendiente)}</p>
        ) : (
          <p>No se puede cobrar hasta que se haga el corte de esa caja.</p>
        )}
      </Aviso>
      {fallo === null || sinConteoAbierto ? null : (
        <Aviso tono="peligro" titulo={fallo} className="mt-(--espacio-2) w-full" />
      )}

      <Dialog
        open={sinConteoAbierto}
        onOpenChange={(abierto) => {
          if (!cerrando) setSinConteoAbierto(abierto);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Corte sin conteo</DialogTitle>
            <DialogDescription>
              Úsalo sólo si nadie contó el efectivo de ese día. Queda marcado “sin conteo” en el
              corte y en la auditoría.
            </DialogDescription>
          </DialogHeader>
          <PinDeSupervisor
            para="corte_sin_conteo"
            idDelCampo="corte-sin-conteo-pin"
            alAutorizar={(autorizada) => {
              void cortarSinConteo(autorizada.token);
            }}
          />
          {cerrando ? (
            <p role="status" className="text-sm text-texto-sutil">
              Haciendo el corte…
            </p>
          ) : null}
          {fallo === null ? null : <Aviso tono="peligro" titulo={fallo} />}
          <Button
            variant="ghost"
            size="lg"
            className="min-h-[max(2.75rem,var(--altura-control))]"
            disabled={cerrando}
            onClick={() => {
              setSinConteoAbierto(false);
            }}
          >
            Cancelar
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
