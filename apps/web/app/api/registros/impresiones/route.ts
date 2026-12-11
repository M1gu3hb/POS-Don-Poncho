import { impresiones } from '@morphiqpos/app/registros';

import { manejadorDeComando } from '~/servidor/ruta';

/**
 * DP-29 · Las impresiones del periodo, por aparato, documento y persona, contra las cuentas
 * cobradas. Sólo lectura; la ven dueño, administrador y gerente.
 */
export const POST = manejadorDeComando(impresiones);

export const runtime = 'nodejs';
