/**
 * DP-27 · LA UTILIDAD EN EL CORTE DEL ROLLO. Puro. Con la MISMA regla y los mismos importes que el PDF
 * y el Tablero (`margenDelCorte`): sólo con permiso de costos y con al menos una venta con costo
 * conocido; si ninguna lo tiene, el bloque no sale.
 */
import {
  centavos,
  comisionDeTerminal,
  margenDelCorte,
  type HojaDelServidor,
  type Valor,
} from '../hoja.ts';
import {
  enPesos,
  enTexto,
  par,
  porcentajeEnTexto,
  seccion,
  type Medidas,
  type SeccionDelPapel,
  type ValorDelPapel,
} from './renglones-del-papel.ts';

const deValor = (valor: Valor): ValorDelPapel => {
  switch (valor.tipo) {
    case 'dinero':
      return enPesos(valor.centavos);
    case 'porcentaje':
      return enTexto(porcentajeEnTexto(valor.puntosBase));
    case 'texto':
      return enTexto(valor.texto);
    case 'nada':
      return enTexto('—');
  }
};

/**
 * En el rollo, las etiquetas del margen van cortas: «(con costo)» y «estimada» suben al título de
 * la sección (un renglón de 58 mm no las cabe) y «Fuera del margen» dice cuántas ventas, no por qué
 * (el porqué está en el PDF). Los importes son los de `margenDelCorte`, al centavo.
 */
const CON_COSTO = ' (con costo)';
const corta = (etiqueta: string): string =>
  etiqueta.replace(CON_COSTO, '').replace('Utilidad neta estimada', 'Utilidad neta');
const ventasEnTexto = (n: number): string => `${String(n)} ${n === 1 ? 'venta' : 'ventas'}`;

/** La utilidad, con la MISMA regla del PDF y del Tablero (`margenDelCorte`), o nada. */
export function utilidad(
  hoja: HojaDelServidor,
  m: Medidas,
  neto: number,
): readonly SeccionDelPapel[] {
  const r = hoja.resumen;
  if (!hoja.verCostos || r.costoCentavos === null || centavos(r.ventaConCostoCentavos) <= 0) {
    return [];
  }
  const comision = comisionDeTerminal(hoja);
  const estimados =
    comision === null || comision === 0
      ? []
      : [{ etiqueta: 'Comisión terminal', centavos: comision }];
  const fuera = r.ventasSinReceta + r.ventasRecetaIncompleta;
  const renglones = margenDelCorte(hoja, neto, estimados)
    // «Gastos operativos $0.00» no dice nada en un papel corto.
    .filter(
      (c) =>
        !(
          c.etiqueta === 'Gastos operativos' &&
          c.valor.tipo === 'dinero' &&
          c.valor.centavos === 0
        ),
    )
    .map((c) =>
      c.etiqueta === 'Fuera del margen'
        ? par(m, c.etiqueta, enTexto(ventasEnTexto(fuera)))
        : par(m, corta(c.etiqueta), deValor(c.valor)),
    );
  return seccion('utilidad', fuera > 0 ? 'UTILIDAD (con costo)' : 'UTILIDAD (estimada)', renglones);
}
