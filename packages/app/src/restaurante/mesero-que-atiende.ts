import 'server-only';

import { ErrorDominio, type Rol } from '@morphiqpos/contracts';
import type { Transaccion } from '@morphiqpos/data';

/**
 * DP-31 · QUIÉN ATIENDE LA MESA QUE ABRE OTRO.
 *
 * La propina de una cuenta es del mesero que la atiende (`ordenes.empleado_atiende_id`, la columna
 * que leen el reporte y la liquidación de propinas). Hasta aquí, quien abría la mesa quedaba como
 * quien la atiende. En Don Poncho la dueña, desde la caja, abre a veces la mesa que el mesero olvidó
 * abrir (pidió en papel y ella la captura): la cuenta quedaba a nombre de la dueña y la propina
 * también, aunque la mesa la atendiera otro.
 *
 * Ahora quien abre puede decir qué mesero la atenderá. Sólo la caja y los mandos: un mesero no abre
 * mesas a nombre de un compañero, porque eso es mover propinas de una persona a otra.
 */

const PUEDEN_ABRIR_A_NOMBRE_DE_OTRO: readonly Rol[] = [
  'cajero',
  'gerente',
  'administrador',
  'dueno',
];

/**
 * El empleo que atenderá la mesa: el elegido si lo hay y es un mesero activo del negocio, o quien
 * la abre. Con candado en la fila del mesero: una baja a la vez espera a esta apertura, o esta ya no
 * lo encuentra activo (lo mismo que `restaurante.repartir_mesas`).
 */
export async function meseroQueAtiende(
  tx: Transaccion,
  datos: {
    readonly organizacionId: string;
    readonly empleoId: string;
    readonly rol: Rol;
    readonly elegido: string | undefined;
  },
): Promise<string> {
  const { elegido, empleoId } = datos;
  if (elegido === undefined || elegido === empleoId) return empleoId;

  if (!PUEDEN_ABRIR_A_NOMBRE_DE_OTRO.includes(datos.rol)) {
    throw new ErrorDominio(
      'MOVIMIENTO_NO_PERMITIDO',
      'Un mesero abre sus propias mesas. Para abrirla a nombre de un compañero, pídeselo a la caja.',
    );
  }

  const mesero = await tx
    .selectFrom('empleos')
    .select('id')
    .where('id', '=', elegido)
    .where('organizacion_id', '=', datos.organizacionId)
    .where('rol', '=', 'mesero')
    .where('activo', '=', true)
    .forUpdate()
    .executeTakeFirst();
  if (mesero === undefined) {
    throw new ErrorDominio(
      'ACCESO_NO_ENCONTRADO',
      'Ese mesero no existe, está dado de baja o no es mesero. Elige otro.',
    );
  }
  return mesero.id;
}
