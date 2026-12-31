'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { crearPulso } from './pulso';

/** Pone a latir el pulso (DP-35) con el caché de quien está dentro. No pinta nada. */
export function PulsoDelAparato(): null {
  const cliente = useQueryClient();
  useEffect(() => {
    const pulso = crearPulso(cliente);
    pulso.arrancar();
    return pulso.parar;
  }, [cliente]);
  return null;
}
