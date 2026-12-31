import 'server-only';

import { obtenerDb, repoComandos } from '@morphiqpos/data';

/**
 * CUÁNDO SE REGISTRÓ LO ÚLTIMO EN EL NEGOCIO (DP-35), o `null` si no se pudo saber.
 *
 * Lo pregunta cada aparato en su pulso para saber si hay gente trabajando. Es una señal, no un
 * dato del negocio: si falla no tumba la lectura de nadie, y quien la recibe supone que sí la hay.
 */
export async function ultimaActividadDelNegocio(organizacionId: string): Promise<string | null> {
  try {
    const instante = await repoComandos.ultimoRegistroDeAuditoria(obtenerDb(), organizacionId);
    return instante?.toISOString() ?? 'ninguna';
  } catch {
    return null;
  }
}
