import { devolverVentaConPin } from '@morphiqpos/app/venta';

import { manejadorDeComando } from '~/servidor/ruta';

/**
 * D-29 · La devolución de una venta cobrada, total o parcial. DP-31: siempre con el usuario y el
 * PIN de un gerente, administrador o dueño (`devolucion-con-pin.ts`).
 */
export const POST = manejadorDeComando(devolverVentaConPin);

export const runtime = 'nodejs';
