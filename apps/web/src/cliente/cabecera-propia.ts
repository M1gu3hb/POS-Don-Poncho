/**
 * Cabecera que marca la petición como propia de la aplicación.
 *
 * Un formulario de otro origen no puede ponerla —añadirla dispara el preflight
 * de CORS y el servidor no lo autoriza—, así que su presencia distingue una
 * escritura nuestra de un CSRF por formulario. Es defensa en profundidad junto
 * a la validación de `Origin`, no en lugar de ella.
 */
export const CABECERA_PETICION_PROPIA = 'x-morphiqpos-request';
