import { registrarResultadoDeImpresion } from '@morphiqpos/app/registros';

import { manejadorDeComando } from '~/servidor/ruta';

/**
 * DP-30 · Cómo acabó cada impresión: salió (la impresora la recibió completa y sin error), falló, o
 * se fue por el navegador sin poder confirmarse. El aparato y la persona los pone la sesión.
 */
export const POST = manejadorDeComando(registrarResultadoDeImpresion);

export const runtime = 'nodejs';
