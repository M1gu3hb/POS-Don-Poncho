/**
 * DP-27 · LOS PRODUCTOS Y LO QUE HAY QUE SURTIR, en el corte del rollo. Puro.
 *
 * Productos: nombre y cantidad, el más vendido primero; la unidad sólo si no son piezas
 * («Barbacoa de horno 3.25 kg»). Sin importes, costos ni opciones: eso está en el PDF.
 * Por surtir: sólo si el servidor mandó alertas (insumos con mínimo); cuántas y hasta cinco
 * nombres con lo que queda. Lo consumido (los insumos gastados) NUNCA sale en el rollo.
 */
import { mismaDimension } from '@morphiqpos/domain/catalogo';

import { esCritica, type AlertaDeLaHoja, type HojaDelServidor } from '../hoja.ts';
import {
  enTexto,
  recortar,
  type Medidas,
  type RenglonDelPapel,
  type SeccionDelPapel,
} from './renglones-del-papel.ts';

/** ¿Se cuenta en piezas? Sin unidad, también (una línea sin unidad es una pieza). */
export function esDePiezas(unidad: string | null | undefined): boolean {
  if (unidad === null || unidad === undefined || unidad.trim() === '') return true;
  return mismaDimension(unidad, 'pieza');
}

/** «21», «3.25 kg». */
export function cantidadDelPapel(cantidad: string, unidad: string | null | undefined): string {
  return esDePiezas(unidad) ? cantidad : `${cantidad} ${(unidad ?? '').trim()}`;
}

/** Para ordenar: la cantidad como número (no es dinero; sólo dice cuál va antes). */
const cuanto = (cantidad: string): number => {
  const n = Number(cantidad);
  return Number.isFinite(n) ? n : 0;
};

export function productosDelPapel(hoja: HojaDelServidor, m: Medidas): readonly SeccionDelPapel[] {
  const renglones: RenglonDelPapel[] = [...hoja.productos]
    .sort(
      (a, b) => cuanto(b.cantidad) - cuanto(a.cantidad) || a.nombre.localeCompare(b.nombre, 'es'),
    )
    .map((p) => ({
      tipo: 'par',
      etiqueta: recortar(p.nombre, m.producto),
      valor: enTexto(cantidadDelPapel(p.cantidad, p.unidad)),
    }));
  return renglones.length === 0
    ? []
    : [{ clave: 'productos', titulo: 'PRODUCTOS', separador: 'fino', renglones }];
}

/** Cuántos nombres de lo que hay que surtir caben en el papel corto. */
export const SURTIR_EN_EL_PAPEL = 5;

export function porSurtir(hoja: HojaDelServidor, m: Medidas): readonly SeccionDelPapel[] {
  if (hoja.alertas.length === 0) return [];
  // Lo crítico primero; dentro de cada grupo, el orden del servidor.
  const ordenadas: AlertaDeLaHoja[] = [
    ...hoja.alertas.filter((a) => esCritica(a)),
    ...hoja.alertas.filter((a) => !esCritica(a)),
  ];
  const renglones: RenglonDelPapel[] = ordenadas.slice(0, SURTIR_EN_EL_PAPEL).map((a) => ({
    tipo: 'par',
    etiqueta: recortar(a.nombre, m.producto),
    valor: enTexto(`queda ${a.existencia} ${a.unidad}`.trim()),
  }));
  const resto = ordenadas.length - SURTIR_EN_EL_PAPEL;
  if (resto > 0) renglones.push({ tipo: 'linea', texto: `y ${String(resto)} más` });
  return [
    {
      clave: 'por-surtir',
      titulo: `POR SURTIR (${String(hoja.alertas.length)})`,
      separador: 'fino',
      renglones,
    },
  ];
}
