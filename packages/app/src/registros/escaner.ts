import 'server-only';

import { PAQUETES_MOSTRADOR } from '@morphiqpos/contracts';
import type { Transaccion } from '@morphiqpos/data';
import { z } from 'zod';

import { definirComando } from '../definicion.ts';

/**
 * DP-32 · ¿EL ESCÁNER SIRVE, Y LO SABEN USAR? CADA VEZ QUE SE ABRE DEJA CÓMO ACABÓ.
 *
 * Hasta aquí el escáner de la cámara (el «Escanear QR» del mesero y el código de barras del cobro)
 * no dejaba nada en el servidor: si el permiso de la cámara estaba negado o la cámara la tenía otra
 * app, el mesero elegía la mesa a mano y nadie se enteraba. Ahora, al cerrarse, la pantalla dice
 * cómo acabó esa vez que se abrió:
 *
 *  - `leyo`: leyó al menos un código que la pantalla aceptó (en el mesero, el QR de una mesa).
 *  - `fallo`: la cámara no arrancó. El código dice por qué (`PERMISO_NEGADO`, `SIN_CAMARA`,
 *    `CAMARA_OCUPADA`, `NO_SOPORTADO`, `DESCONOCIDO`). Manda sobre los otros dos: si después se
 *    tecleó el código a mano, lo que hay que arreglar sigue siendo la cámara.
 *  - `cancelado`: se cerró sin leer nada y sin que la cámara fallara.
 *
 * Además lleva cuántos códigos leyó que la pantalla NO aceptó (un QR que no es de una mesa: señal de
 * que el personal no sabe qué escanear), si se pasó a la entrada manual o a «Elegir la mesa», con
 * qué motor leyó y cuánto duró abierto. NUNCA lleva lo que se leyó: el QR de una mesa es la llave de
 * su portal.
 *
 * Quién y en qué aparato lo pone el envoltorio (la sesión), no la pantalla. Sin migración: vive en
 * la auditoría, igual que `impresion.registrar_resultado` (DP-30).
 */

export const PANTALLAS_CON_ESCANER = ['mesero', 'cobro'] as const;
export const MOTORES_DEL_ESCANER = ['nativo', 'zxing', 'ninguno'] as const;
export const RESULTADOS_DEL_ESCANER = ['leyo', 'fallo', 'cancelado'] as const;
export const FALLOS_DEL_ESCANER = [
  'PERMISO_NEGADO',
  'SIN_CAMARA',
  'CAMARA_OCUPADA',
  'NO_SOPORTADO',
  'DESCONOCIDO',
] as const;

export const REGISTRAR_SESION_DEL_ESCANER = 'escaner.registrar_sesion';

/** Más de esto no es una sesión de escaneo: es una pestaña olvidada. Se recorta, no se rechaza. */
export const DURACION_MAXIMA_MS = 24 * 60 * 60 * 1000;
const LECTURAS_MAXIMAS = 10_000;

export const entradaSesionDelEscaner = z
  .strictObject({
    pantalla: z.enum(PANTALLAS_CON_ESCANER),
    motor: z.enum(MOTORES_DEL_ESCANER),
    resultado: z.enum(RESULTADOS_DEL_ESCANER),
    codigo: z.enum(FALLOS_DEL_ESCANER).nullable(),
    /** Códigos que la pantalla aceptó. */
    leidos: z.number().int().min(0).max(LECTURAS_MAXIMAS),
    /** Códigos que se leyeron y la pantalla rechazó (un QR que no es de una mesa). */
    rechazados: z.number().int().min(0).max(LECTURAS_MAXIMAS),
    /** Se pasó a la entrada manual o a «Elegir la mesa». */
    manual: z.boolean(),
    duracionMs: z.number().int().min(0).max(DURACION_MAXIMA_MS),
  })
  .refine((e) => (e.resultado === 'fallo') === (e.codigo !== null), {
    path: ['codigo'],
    message: 'Sólo un fallo lleva código.',
  })
  // Un fallo de cámara puede acabar con códigos tecleados a mano: el fallo manda, porque es lo que
  // hay que arreglar. «Leyó» y «cancelado» sí se distinguen por lo aceptado.
  .refine((e) => e.resultado === 'fallo' || (e.resultado === 'leyo') === e.leidos > 0, {
    path: ['leidos'],
    message: '«Leyó» si y sólo si aceptó al menos un código.',
  });

export const registrarSesionDelEscaner = definirComando<
  Transaccion,
  typeof entradaSesionDelEscaner,
  { readonly registrado: true }
>({
  nombre: REGISTRAR_SESION_DEL_ESCANER,
  entidad: 'escaner',
  escribe: true,
  // Los que abren el escáner: el mesero y quien cobra, más los que pueden hacer lo mismo que ellos.
  roles: ['cajero', 'mesero', 'gerente', 'administrador', 'dueno'],
  paquetes: PAQUETES_MOSTRADOR,
  entrada: entradaSesionDelEscaner,
  // eslint-disable-next-line @typescript-eslint/require-await -- sólo deja el rastro; lo escribe el envoltorio.
  async ejecutar(ctx, entrada) {
    ctx.auditar({
      entidadId: null,
      payload: {
        pantalla: entrada.pantalla,
        motor: entrada.motor,
        resultado: entrada.resultado,
        codigo: entrada.codigo,
        leidos: entrada.leidos,
        rechazados: entrada.rechazados,
        manual: entrada.manual,
        duracionMs: entrada.duracionMs,
      },
    });
    return { registrado: true };
  },
});
