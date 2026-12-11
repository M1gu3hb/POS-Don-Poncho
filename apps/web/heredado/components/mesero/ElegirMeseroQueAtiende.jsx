'use client';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { UserCheck } from 'lucide-react';
import { api } from '@/api/cliente';
import { ROLES } from '@/lib/constants';
import { claves } from '~/cliente/claves-de-consulta';

/**
 * DP-31 · «¿Quién atenderá esta mesa?» al abrirla desde la caja o como dueño.
 *
 * La propina de la cuenta es del mesero que la atiende. Cuando la abre la caja (la mesa que el mesero
 * olvidó abrir), la cuenta quedaba a nombre de quien la abrió y la propina con ella. Aquí se elige al
 * mesero; el servidor (`restaurante.abrir_mesa`, campo `atiende`) comprueba que exista y esté activo.
 *
 * `useMeserosActivos` lo usa también el diálogo para saber si hay a quién elegir: sin meseros
 * activos no se pregunta nada y la mesa queda a nombre de quien la abre, como antes.
 */
export function useMeserosActivos(habilitado) {
  const { data: usuarios = [], isFetched } = useQuery({
    queryKey: claves.usuarios.meseros(),
    queryFn: () => api.entidades.UsuarioPOS.filter({ activo: true, rol: ROLES.WAITER }),
    initialData: [],
    enabled: habilitado,
  });
  const meseros = (Array.isArray(usuarios) ? usuarios : []).filter((u) => u?.rol === ROLES.WAITER);
  return { meseros, listos: isFetched };
}

export default function ElegirMeseroQueAtiende({ meseros, valor, onCambio }) {
  return (
    <div className="rounded-xl border-2 border-primary/40 p-3 space-y-2" data-elegir-mesero="">
      <p className="text-xs font-semibold flex items-center gap-1">
        <UserCheck className="w-3.5 h-3.5 text-primary" />
        ¿Qué mesero atenderá esta mesa? *
      </p>
      <p className="text-[11px] text-muted-foreground">
        La cuenta y su propina quedan a nombre del mesero que elijas, no de quien abre la mesa.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {meseros.map((m) => {
          const elegido = valor === m.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={elegido}
              onClick={() => onCambio(m.id)}
              className={`min-h-11 rounded-lg border px-2 text-sm font-medium text-left truncate ${
                elegido ? 'border-primary bg-primary/15 text-primary' : 'border-border'
              }`}
            >
              {m.nombre}
            </button>
          );
        })}
      </div>
    </div>
  );
}
