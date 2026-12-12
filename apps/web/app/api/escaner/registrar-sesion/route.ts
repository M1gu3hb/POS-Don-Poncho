import { registrarSesionDelEscaner } from '@morphiqpos/app/registros';

import { manejadorDeComando } from '~/servidor/ruta';

/**
 * DP-32 · Cómo acabó cada vez que se abrió el escáner de la cámara: leyó, falló la cámara (y por
 * qué) o se cerró sin leer. Nunca lo que se leyó. El aparato y la persona los pone la sesión.
 */
export const POST = manejadorDeComando(registrarSesionDelEscaner);

export const runtime = 'nodejs';
