import 'server-only';

/** Los comandos de venta (F1.1-A-06, A-07, A-09, A-12). */

export { agregarLinea, cambiarCantidad, crearOrden, quitarLinea, vaciarOrden } from './carrito.ts';
export { estadoDeVenta, ticketDeOrden, type EstadoVenta, type TicketImpreso } from './consultas.ts';
export { cobrarOrden, type ResultadoCobro } from './cobrar.ts';
export { repartirPagos, type PagoEntrante, type PagoValidado } from './pagos.ts';
export { cotizar, IMPUESTO_POR_OMISION, type Cotizacion, type LineaCotizada } from './cotizar.ts';

export {
  CLAVE_DESCUENTOS_PERMITIDOS,
  descuentosPermitidosEn,
  entradaPermitirDescuentos,
  permitirDescuentos,
} from './descuentos-permitidos.ts';

export {
  aplicarDescuento,
  entradaAplicarDescuento,
  entradaTopeDeDescuento,
  topeDeDescuento,
  type QuienAutoriza,
  type ResultadoDescuentoDeMostrador,
  type ResultadoTopeDeDescuento,
} from './descuento-de-mostrador.ts';

export {
  devolverVenta,
  entradaDevolverVenta,
  entradaVentaParaDevolver,
  ventaParaDevolver,
  type LineaDevuelta,
  type LineaParaDevolver,
  type ResultadoDevolucionDeVenta,
  type VentaParaDevolver,
} from './devolucion-de-venta.ts';
export { devolverVentaConPin, entradaDevolverVentaConPin } from './devolucion-con-pin.ts';
export {
  descuentoAutorizadoComando,
  entradaDescuentoAutorizado,
  type DescuentoAutorizado,
} from './descuento-autorizado.ts';
export {
  entradaTopesDeLosPuestos,
  topesDeLosPuestos,
  type TopeDelPuesto,
} from './topes-de-los-puestos.ts';

// DP-20 · Cada ticket que sale queda registrado; desde el segundo dice «REIMPRESIÓN».
export { registrarImpresion, type ResultadoRegistrarImpresion } from './impresion-del-ticket.ts';
