import 'server-only';

import { ErrorDominio, PAQUETES_OPERATIVOS, validarEntorno } from '@morphiqpos/contracts';
import type { Transaccion } from '@morphiqpos/data';
import { z } from 'zod';

import { definirComando, type ContextoComando } from '../definicion.ts';
import { leerAutorizacion, type CargaDeAutorizacion } from '../identidad/supervisor.ts';

import { gastarLaAutorizacion } from './autorizacion-de-un-uso.ts';
import {
  QUIEN_DEVUELVE,
  devolverVenta,
  entradaDevolverVenta,
  type ResultadoDevolucionDeVenta,
} from './devolucion-de-venta.ts';

/**
 * DP-31 · DEVOLVER UNA VENTA PIDE USUARIO Y PIN, SIEMPRE.
 *
 * En Don Poncho la caja trabaja con la sesión del dueño: la dueña cobra desde su cuartito, y quien
 * se siente ahí un momento tiene en la mano todo lo del dueño. Devolver es dinero que sale sin
 * mercancía que salga (`devolucion-de-venta.ts`, «Quién»), y una devolución con la sesión abierta no
 * decía quién la hizo de verdad. Ahora la pantalla pide elegir a un gerente, administrador o dueño y
 * su PIN (`/api/identidad/supervisor`, `para: 'devolucion'`, atada a ESA venta), y el servidor no
 * devuelve nada sin esa firma. Quien ya es de mando teclea el suyo: una tableta olvidada no sirve
 * para devolver.
 *
 * La firma es de UN uso y se gasta dentro de la misma transacción que la devolución: si la
 * devolución falla, la firma sigue servible; y dos usos a la vez se forman en fila y el segundo se
 * rechaza. Quién autorizó queda en la auditoría de la devolución (`autorizadoPor`).
 *
 * Es una envoltura de `devolverVenta`, con su mismo nombre de comando, roles y fronteras: la cuenta
 * del dinero no cambia, y sus pruebas siguen probando esa cuenta.
 */

export const entradaDevolverVentaConPin = entradaDevolverVenta.safeExtend({
  autorizacion: z.string().min(20).max(2_000),
});

const SIN_PIN =
  'Devolver dinero pide el usuario y el PIN de un gerente, administrador o dueño, aunque la sesión sea del dueño.';

function exigirLaFirma(
  ctx: ContextoComando<Transaccion>,
  ordenId: string,
  autorizacion: string,
): CargaDeAutorizacion {
  const { organizacionId, empleoId } = ctx.ambito;
  const carga = leerAutorizacion(
    autorizacion,
    { organizacionId, solicitaEmpleoId: empleoId, cuenta: ordenId, para: 'devolucion' },
    validarEntorno(process.env).SESSION_SECRET,
    ctx.ahora,
  );
  if (carga === null) {
    throw new ErrorDominio(
      'PUESTO_NO_OTORGABLE',
      `${SIN_PIN} La que llegó venció o es de otra venta: que quien autoriza teclee su PIN otra vez.`,
      { pidePin: true },
    );
  }
  return carga;
}

export const devolverVentaConPin = definirComando<
  Transaccion,
  typeof entradaDevolverVentaConPin,
  ResultadoDevolucionDeVenta
>({
  nombre: devolverVenta.nombre,
  entidad: devolverVenta.entidad,
  escribe: true,
  roles: [...QUIEN_DEVUELVE],
  paquetes: PAQUETES_OPERATIVOS,
  sucursal: { ordenId: 'ordenes', 'lineas[].ordenLineaId': 'orden_lineas' },
  entrada: entradaDevolverVentaConPin,
  async ejecutar(ctx, entrada) {
    const { autorizacion, ...devolucion } = entrada;
    const carga = exigirLaFirma(ctx, devolucion.ordenId, autorizacion);
    await ctx.paso('gastar_autorizacion', () =>
      gastarLaAutorizacion(ctx.tx, ctx.ambito.organizacionId, carga, {
        mensaje:
          'Esa autorización ya se usó: cada devolución lleva su PIN. Que quien autoriza lo teclee otra vez.',
        datos: { pidePin: true },
      }),
    );
    // El rastro de la devolución lleva la firma: así se gasta (`autorizacion`) y así se sabe
    // quién la autorizó.
    const conLaFirma: ContextoComando<Transaccion> = {
      ...ctx,
      auditar: (datos) => {
        ctx.auditar({
          ...datos,
          payload: {
            ...datos.payload,
            autorizacion: carga.n,
            autorizadoPor: carga.supervisor,
            autorizadoRol: carga.rol,
          },
        });
      },
    };
    return devolverVenta.ejecutar(conLaFirma, devolucion);
  },
});
