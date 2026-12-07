/**
 * DP-27 · EL CORTE DE CAJA EN EL ROLLO DE LA IMPRESORA DE TICKETS, CORTO. Puro: ni React ni red.
 *
 * Sale de UNA lectura, `caja.hoja_del_corte` (la hoja que verifica el QA de dinero): nada se calcula
 * con listas del navegador. Aquí se decide qué sale, qué no, en qué orden y cómo se recorta; el
 * componente (`CorteEnTicket.tsx`) sólo lo pinta. Las cuentas son las de `hoja.ts`, las mismas del PDF.
 *
 * Lo que NO sale, a propósito: el inventario gastado (los insumos consumidos), los importes y costos
 * de cada producto y las opciones (están en el PDF). La utilidad, sólo con costos y con al menos una
 * venta con costo conocido; si ninguna lo tiene, el bloque no sale (el PDF dice «—, sin receta»).
 */
import { nombreVisibleDelNegocio } from '../../marca/nombre-visible.ts';
import {
  centavos,
  dejadoDe,
  diaYHora,
  folioDe,
  MOVIMIENTO,
  nombreDelMetodo,
  SIN_CONTEO,
  sinConteo,
  totalDePropinas,
  totalDevuelto,
  type HojaDelServidor,
} from '../hoja.ts';
import { productosDelPapel, porSurtir } from './productos-del-papel.ts';
import { utilidad } from './utilidad-del-papel.ts';
import {
  cuentas,
  enPesos,
  enTexto,
  medidasDelRollo,
  mesaCorta,
  pagoCorto,
  par,
  recortar,
  seccion,
  type AnchoDelRollo,
  type Medidas,
  type PapelDelCorte,
  type RenglonDelPapel,
  type SeccionDelPapel,
} from './renglones-del-papel.ts';

function ventas(
  hoja: HojaDelServidor,
  m: Medidas,
  ancho: AnchoDelRollo,
): readonly SeccionDelPapel[] {
  const filas: RenglonDelPapel[] = hoja.ventas.map((v) => ({
    tipo: 'venta',
    folio: recortar(v.folio ?? 's/f', m.largoDelFolio),
    // En 58 mm no cabe todo: la mesa es lo primero que se cae.
    mesa: ancho === 58 ? null : mesaCorta(v.mesa, v.canal),
    atendio: recortar(v.atendio ?? '—', m.atendio),
    pago: pagoCorto(v.pago),
    centavos: centavos(v.totalCentavos),
  }));
  const total = Math.max(hoja.resumen.tickets, hoja.ventas.length);
  // El servidor manda 500 como máximo (`TOPE_DE_FILAS`): si hubo más, el papel lo dice.
  if (hoja.ventas.length < hoja.resumen.tickets) {
    filas.push({
      tipo: 'linea',
      texto: `se muestran ${String(hoja.ventas.length)} de ${String(hoja.resumen.tickets)}`,
    });
  }
  return seccion('ventas', `VENTAS (${String(total)})`, filas);
}

function porMesero(hoja: HojaDelServidor, m: Medidas): readonly SeccionDelPapel[] {
  const personas = hoja.porPersona.map((p) =>
    par(m, recortar(p.nombre ?? 'Sin asignar', m.quien), enPesos(centavos(p.importeCentavos)), {
      detalle: cuentas(p.ventas),
    }),
  );
  const propinas =
    totalDePropinas(hoja) === 0
      ? []
      : hoja.extras.propinasPorMesero
          .filter((p) => centavos(p.propinaCentavos) !== 0)
          .map((p) =>
            par(
              m,
              recortar(p.mesero ?? 'Sin mesero', m.quien),
              enPesos(centavos(p.propinaCentavos)),
              {
                detalle: cuentas(p.cuentas),
              },
            ),
          );
  return [
    ...seccion('por-mesero', 'POR MESERO', personas),
    ...seccion('propinas-por-mesero', 'PROPINAS POR MESERO', propinas),
  ];
}

function dinero(hoja: HojaDelServidor, m: Medidas): readonly SeccionDelPapel[] {
  const renglones: RenglonDelPapel[] = hoja.metodos
    .filter((x) => x.pagos > 0 || centavos(x.ventasCentavos) !== 0)
    .map((x) => par(m, nombreDelMetodo(x.metodo), enPesos(centavos(x.ventasCentavos))));
  const propinas = totalDePropinas(hoja);
  if (propinas > 0) renglones.push(par(m, 'Propinas', enPesos(propinas)));
  const descuento = centavos(hoja.resumen.descuentoCentavos);
  if (descuento > 0) renglones.push(par(m, 'Descuentos', enPesos(descuento)));
  const devuelto = totalDevuelto(hoja);
  if (devuelto > 0) {
    renglones.push(par(m, `Devoluciones (${String(hoja.devoluciones.length)})`, enPesos(devuelto)));
  }
  // Una hoja vieja (noviembre) no trae el total de cancelaciones: esa parte no sale.
  const canceladas = hoja.cancelacionesTotal;
  if (canceladas !== undefined && canceladas.cuantas > 0) {
    renglones.push(
      par(
        m,
        `Cancelaciones (${String(canceladas.cuantas)})`,
        enPesos(centavos(canceladas.montoCentavos)),
      ),
    );
    const perdida = centavos(canceladas.perdidaCentavos);
    if (perdida > 0) renglones.push(par(m, 'Pérdida (ya preparado)', enPesos(perdida)));
  }
  return seccion('dinero', 'DINERO', renglones);
}

/**
 * La DIFERENCIA, con lo que quiere decir al lado («(sobra)», «(falta)», «(cuadra)»). Sin conteo,
 * nunca «$0.00»: dice «Sin conteo».
 */
function diferencia(hoja: HojaDelServidor, m: Medidas): RenglonDelPapel {
  const s = hoja.sesion;
  if (sinConteo(s)) return par(m, 'DIFERENCIA', enTexto(SIN_CONTEO), { grande: true });
  if (s.diferenciaCentavos === null) return par(m, 'DIFERENCIA', enTexto('—'), { grande: true });
  const d = centavos(s.diferenciaCentavos);
  const dice = d > 0 ? '(sobra)' : d < 0 ? '(falta)' : '(cuadra)';
  return par(m, 'DIFERENCIA', enPesos(d, true), { detalle: dice, grande: true });
}

function efectivo(hoja: HojaDelServidor, m: Medidas): readonly SeccionDelPapel[] {
  const s = hoja.sesion;
  const renglones: RenglonDelPapel[] = hoja.movimientos
    .filter((x) => centavos(x.montoCentavos) !== 0)
    .map((x) =>
      par(
        m,
        `${MOVIMIENTO[x.tipo] ?? x.tipo}${x.cuantos > 1 ? ` (${String(x.cuantos)})` : ''}`,
        enPesos(centavos(x.montoCentavos)),
      ),
    );
  const deApertura = centavos(s.fondoInicialCentavos) - centavos(s.fondoEsperadoCentavos);
  if (deApertura !== 0) renglones.push(par(m, 'Diferencia de apertura', enPesos(deApertura, true)));
  const nadieConto = sinConteo(s);
  renglones.push(
    par(
      m,
      'Esperado',
      s.esperadoCentavos === null ? enTexto('—') : enPesos(centavos(s.esperadoCentavos)),
    ),
    par(
      m,
      'Contado',
      nadieConto
        ? enTexto(SIN_CONTEO)
        : s.contadoCentavos === null
          ? enTexto('—')
          : enPesos(centavos(s.contadoCentavos)),
    ),
    diferencia(hoja, m),
  );
  const dejado = nadieConto ? null : dejadoDe(s);
  if (dejado !== null) renglones.push(par(m, 'Se dejó en caja', enPesos(dejado)));
  return seccion('efectivo', 'EFECTIVO EN CAJA', renglones);
}

function totales(hoja: HojaDelServidor, m: Medidas): readonly SeccionDelPapel[] {
  const r = hoja.resumen;
  const bruto = centavos(r.totalCentavos);
  const devuelto = totalDevuelto(hoja);
  const neto = bruto - devuelto;
  const renglones: RenglonDelPapel[] =
    devuelto === 0
      ? [par(m, 'TOTAL VENTAS', enPesos(bruto), { grande: true })]
      : [
          par(m, 'Venta bruta', enPesos(bruto)),
          par(m, 'Devuelto', enPesos(-devuelto)),
          par(m, 'VENTA NETA', enPesos(neto), { grande: true }),
        ];
  renglones.push(
    par(
      m,
      `${cuentas(r.tickets)} · promedio`,
      enPesos(r.tickets === 0 ? 0 : Math.round(bruto / r.tickets)),
    ),
  );
  const propinas = totalDePropinas(hoja);
  if (propinas > 0) renglones.push(par(m, 'Total con propinas', enPesos(neto + propinas)));
  const delDia = hoja.ventasDelDia;
  if (delDia !== undefined && delDia !== null && delDia.cajas > 1) {
    renglones.push(
      par(
        m,
        `Día completo (${String(delDia.cajas)} cajas)`,
        enPesos(centavos(delDia.totalCentavos)),
      ),
    );
  }
  return seccion('totales', null, renglones, 'grueso');
}

function encabezado(hoja: HojaDelServidor, ahora: Date, m: Medidas): readonly string[] {
  const s = hoja.sesion;
  const quien = (nombre: string | null): string =>
    nombre === null || nombre.trim() === '' ? '' : ` · ${recortar(nombre, m.quien)}`;
  return [
    `Abrió ${diaYHora(s.abiertaEn)}${quien(s.abrio)}`,
    ...(s.cerradaEn === null ? [] : [`Cerró ${diaYHora(s.cerradaEn)}${quien(s.cerro)}`]),
    `Impreso ${diaYHora(ahora)}`,
  ];
}

export function corteEnTicket(
  hoja: HojaDelServidor,
  ahora: Date,
  ancho: AnchoDelRollo = 80,
): PapelDelCorte {
  const m = medidasDelRollo(ancho);
  const s = hoja.sesion;
  const neto = centavos(hoja.resumen.totalCentavos) - totalDevuelto(hoja);
  const nota =
    s.notasCierre === null || s.notasCierre.trim() === '' ? null : recortar(s.notasCierre, m.nota);
  return {
    ancho,
    negocio: nombreVisibleDelNegocio(hoja.negocio.nombre),
    titulo: 'CORTE DE CAJA',
    folio: folioDe(s),
    aparato: s.terminal,
    encabezado: encabezado(hoja, ahora, m),
    nota,
    sinConteo: sinConteo(s),
    secciones: [
      ...ventas(hoja, m, ancho),
      ...porMesero(hoja, m),
      ...productosDelPapel(hoja, m),
      ...dinero(hoja, m),
      ...efectivo(hoja, m),
      ...utilidad(hoja, m, neto),
      ...porSurtir(hoja, m),
      ...totales(hoja, m),
    ],
    pie: ['Firma: ____________________', 'Documento interno'],
  };
}
