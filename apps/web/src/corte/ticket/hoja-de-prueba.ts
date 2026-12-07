import type { HojaDelServidor } from '../hoja.ts';
import { corteEnTicket } from './corte-en-ticket.ts';
import {
  valorEnTexto,
  type PapelDelCorte,
  type RenglonDelPapel,
  type SeccionDelPapel,
} from './renglones-del-papel.ts';

/**
 * DP-27 · Una hoja del corte para las pruebas del rollo (y, al final, cómo leer el papel que sale): un domingo de Don Poncho, cerrado con
 * conteo, sin recetas ni inventario (como hoy en producción). Cada prueba cambia lo suyo.
 */
export function hojaDePrueba(cambios: Partial<HojaDelServidor> = {}): HojaDelServidor {
  return {
    verCostos: true,
    negocio: {
      nombre: 'La Tradicional Barbacoa de Don Poncho',
      direccion: null,
      telefono: null,
      correo: null,
      rfc: null,
      logoUrl: null,
      marca: 'MorphiqPOS',
      pie: null,
      descargarAlCerrar: true,
      comisionTerminalBp: null,
    },
    sesion: {
      id: 's-106',
      serie: 'CC',
      folio: '106',
      folioVisible: 'CC-106',
      estado: 'cerrada',
      turno: null,
      abiertaEn: '2026-12-05T16:39:00.000Z',
      cerradaEn: '2026-12-06T17:13:00.000Z',
      notasApertura: null,
      notasCierre: null,
      fondoInicialCentavos: '500000',
      fondoEsperadoCentavos: '500000',
      fondoMonedasCentavos: '500000',
      fondoChicosCentavos: '0',
      fondoGrandesCentavos: '0',
      contadoCentavos: '1000000',
      retiradoCentavos: '500000',
      esperadoCentavos: '931600',
      diferenciaCentavos: '68400',
      boteContadoCentavos: null,
      saldoRecargasAperturaCentavos: '0',
      saldoRecargasCierreCentavos: null,
      terminal: 'Aparato 32',
      sucursal: 'Matriz',
      abrio: 'Dueño',
      cerro: 'Dueño',
    },
    movimientos: [
      { tipo: 'apertura', montoCentavos: '500000', cuantos: 1 },
      { tipo: 'venta', montoCentavos: '431600', cuantos: 4 },
    ],
    ajustes: [],
    conteo: [],
    metodos: [
      { metodo: 'tarjeta', ventasCentavos: '485925', propinasCentavos: '32000', pagos: 4 },
      { metodo: 'efectivo', ventasCentavos: '431600', propinasCentavos: '0', pagos: 4 },
      { metodo: 'transferencia', ventasCentavos: '25000', propinasCentavos: '0', pagos: 1 },
    ],
    resumen: {
      tickets: 3,
      totalCentavos: '942525',
      descuentoCentavos: '10000',
      impuestosCentavos: '0',
      costoCentavos: '0',
      ventaConCostoCentavos: '0',
      costoConocidoCentavos: null,
      ventasSinReceta: 3,
      ventasRecetaIncompleta: 0,
    },
    ventas: [
      venta('A-1136', 'Mesa 4', 'aqui', 'Emilio', '121250', 'efectivo'),
      venta('A-1137', 'Mesa 9', 'aqui', 'luz', '86000', 'tarjeta'),
      venta('A-1138', null, 'llevar', 'Alan', '735275', 'efectivo + tarjeta'),
    ],
    productos: [
      producto('Café de olla', '20', 'pieza'),
      producto('Barbacoa de horno', '3.25', 'kg'),
      producto('Consomé de carnero', '21', 'pieza'),
    ],
    porPersona: [
      { nombre: 'Emilio', ventas: 1, importeCentavos: '121250', lineas: 3, descuentoCentavos: '0' },
      { nombre: 'luz', ventas: 1, importeCentavos: '86000', lineas: 2, descuentoCentavos: '0' },
      { nombre: 'Alan', ventas: 1, importeCentavos: '735275', lineas: 9, descuentoCentavos: '0' },
    ],
    gastos: [],
    pagadosDeLaCaja: [],
    cancelaciones: [],
    cancelacionesTotal: { cuantas: 2, montoCentavos: '31000', perdidaCentavos: '0' },
    corteHasta: '2026-12-06T17:13:00.000Z',
    parcial: false,
    alcanceDeCancelaciones: 'caja',
    descuentosPorUsuario: [],
    devoluciones: [],
    alertas: [],
    insumos: [],
    salidasSinVenta: [],
    extras: {
      plantilla: 'restaurante',
      propinasPorMesero: [
        { mesero: 'Emilio', propinaCentavos: '20000', cuentas: 1 },
        { mesero: 'luz', propinaCentavos: '12000', cuentas: 1 },
      ],
    },
    ventasDelDia: null,
    ...cambios,
  };
}

export function venta(
  folio: string,
  mesa: string | null,
  canal: string,
  atendio: string | null,
  totalCentavos: string,
  pago: string | null,
): HojaDelServidor['ventas'][number] {
  return {
    folio,
    cobradaEn: '2026-12-06T16:00:00.000Z',
    mesa,
    nombrePedido: null,
    cliente: null,
    canal,
    productos: null,
    totalCentavos,
    pago,
    atendio,
  };
}

export function producto(
  nombre: string,
  cantidad: string,
  unidad: string,
): HojaDelServidor['productos'][number] {
  return {
    nombre,
    categoria: null,
    lineas: 1,
    cantidad,
    unidad,
    totalCentavos: '10000',
    costoCentavos: '0',
    lineasSinCosto: 1,
    lineasSinReceta: 1,
    esServicio: false,
    familia: null,
    linea: null,
    margenObjetivoBp: null,
    vendio: null,
  };
}

export function alerta(
  nombre: string,
  existencia: string,
  critico: string,
): HojaDelServidor['alertas'][number] {
  return {
    nombre,
    existencia,
    minimo: '10',
    critico,
    unidad: 'kg',
    proveedor: null,
    ventaDeCatorceDias: '0',
    ventaDeNoventaDias: '0',
    costoUnitarioCentavos: null,
    unidadCompra: null,
    diasHastaLaVisita: null,
    presentacionesSugeridas: 0,
    diasQueAlcanza: null,
  };
}

// ── Para leer el papel en las pruebas ───────────────────────────────────────────

/** La hora en que «se imprime» el papel de las pruebas (domingo 6-12, 11:14 en la CDMX). */
export const AHORA = new Date('2026-12-06T17:14:00.000Z');
export const papel = (hoja: HojaDelServidor, ancho: 58 | 80 = 80): PapelDelCorte =>
  corteEnTicket(hoja, AHORA, ancho);

export const seccion = (
  p: PapelDelCorte,
  clave: SeccionDelPapel['clave'],
): SeccionDelPapel | undefined => p.secciones.find((s) => s.clave === clave);
export const claves = (p: PapelDelCorte): string[] => p.secciones.map((s) => s.clave);

/** El valor (ya escrito) del renglón con esa etiqueta, en esa sección. */
export function valor(
  p: PapelDelCorte,
  clave: SeccionDelPapel['clave'],
  etiqueta: string,
): string | undefined {
  const r = seccion(p, clave)?.renglones.find(
    (x): x is Extract<RenglonDelPapel, { tipo: 'par' }> =>
      x.tipo === 'par' && x.etiqueta === etiqueta,
  );
  return r === undefined ? undefined : valorEnTexto(r.valor);
}
export function detalle(
  p: PapelDelCorte,
  clave: SeccionDelPapel['clave'],
  etiqueta: string,
): string | undefined {
  const r = seccion(p, clave)?.renglones.find((x) => x.tipo === 'par' && x.etiqueta === etiqueta);
  return r?.tipo === 'par' ? r.detalle : undefined;
}
export const etiquetas = (p: PapelDelCorte, clave: SeccionDelPapel['clave']): string[] =>
  (seccion(p, clave)?.renglones ?? []).map((r) =>
    r.tipo === 'par' ? r.etiqueta : r.tipo === 'linea' ? r.texto : r.folio,
  );
/** El objeto sin esas llaves: como llega de un servidor que todavía no las mandaba. */
export function sinCampos<T extends object>(objeto: T, ...llaves: readonly (keyof T)[]): T {
  return Object.fromEntries(
    Object.entries(objeto).filter(([llave]) => !llaves.some((l) => l === llave)),
  ) as T;
}
export const todoElTexto = (p: PapelDelCorte): string =>
  JSON.stringify([p.encabezado, p.nota, p.secciones, p.pie]);
