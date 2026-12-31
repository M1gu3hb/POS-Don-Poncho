'use client';

import { useQuery } from '@tanstack/react-query';
import { Aviso } from '@morphiqpos/ui/sistema';
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { leerPendienteDeCorte } from '~/caja/corte-pendiente.ts';
import { invocarComando } from '~/cliente/api';
import { enVivo } from '~/pulso/pulso';
import { EN_VIVO } from '~/pulso/ritmo';

/**
 * DP-26 · El tablero del dueño, administrador y gerente avisa de la caja que sigue abierta de un
 * día de trabajo anterior: el servidor no deja cobrar con ella, y quien manda lo tiene que saber
 * aunque no esté parado en la caja. Lee `caja.estado` (la misma pregunta que la pantalla de la
 * caja) y dice la frase que el servidor armó. «Ir a la Caja» lo pone quien pinta (su enrutador).
 *
 * Su llave cuelga de `cortes_caja_estado`: abrir, cortar o cerrar la caja la refrescan.
 */
export function AvisoDeCajaSinCortar({
  visible,
  accion,
}: {
  /** Sólo quien manda lo ve; el servidor además le da `caja.estado` sólo a roles de caja y mando. */
  readonly visible: boolean;
  readonly accion: ReactNode;
}) {
  const estado = useQuery({
    queryKey: ['cortes_caja_estado', 'pendiente_del_tablero'],
    queryFn: () => invocarComando<unknown>('/api/caja/estado', {}),
    enabled: visible,
    meta: enVivo(EN_VIVO.deVezEnCuando),
    staleTime: 10_000,
    retry: false,
  });
  const pendiente = leerPendienteDeCorte(estado.data);
  if (!visible || pendiente === null) return null;
  return (
    <Aviso
      tono="peligro"
      anuncio="estado"
      icono={
        <TriangleAlert aria-hidden="true" className="size-[calc(var(--altura-control)*0.55)]" />
      }
      titulo={<span className="text-base font-bold md:text-lg">{pendiente.aviso}</span>}
      accion={accion}
    >
      No se puede cobrar con esa caja hasta que se haga su corte.
    </Aviso>
  );
}
