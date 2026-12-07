import { describe, expect, it } from 'vitest';

import {
  AHORA,
  alerta,
  claves,
  etiquetas,
  hojaDePrueba,
  papel,
  seccion,
  sinCampos,
  valor,
} from './hoja-de-prueba.ts';
import { pesos } from './renglones-del-papel.ts';

/**
 * DP-27 · EL CORTE EN EL ROLLO (2 de 2): el dinero, las devoluciones, la utilidad, lo que hay que
 * surtir, los totales (iguales a la hoja, al centavo) y los casos de borde (0 ventas, una hoja vieja).
 */
describe('DINERO: por método y lo demás sólo si es mayor que cero', () => {
  it('métodos, propinas, descuentos y cancelaciones', () => {
    const p = papel(hojaDePrueba());
    expect(etiquetas(p, 'dinero')).toEqual([
      'Tarjeta',
      'Efectivo',
      'Transferencia',
      'Propinas',
      'Descuentos',
      'Cancelaciones (2)',
    ]);
    expect(valor(p, 'dinero', 'Propinas')).toBe('$320.00');
    expect(valor(p, 'dinero', 'Cancelaciones (2)')).toBe('$310.00');
  });

  it('la pérdida de lo cancelado ya preparado, si la hubo', () => {
    const p = papel(
      hojaDePrueba({
        cancelacionesTotal: { cuantas: 1, montoCentavos: '9000', perdidaCentavos: '4500' },
      }),
    );
    expect(valor(p, 'dinero', 'Pérdida (ya preparado)')).toBe('$45.00');
  });

  it('sin propinas: ni renglón, ni propinas por mesero, ni total con propinas', () => {
    const base = hojaDePrueba();
    const p = papel(
      hojaDePrueba({ metodos: base.metodos.map((m) => ({ ...m, propinasCentavos: '0' })) }),
    );
    expect(etiquetas(p, 'dinero')).not.toContain('Propinas');
    expect(claves(p)).not.toContain('propinas-por-mesero');
    expect(etiquetas(p, 'totales')).not.toContain('Total con propinas');
  });
});

describe('devoluciones', () => {
  it('bruto, devuelto y VENTA NETA al final; y el renglón en DINERO', () => {
    const p = papel(
      hojaDePrueba({
        devoluciones: [
          {
            folio: 'A-1100',
            devueltaEn: AHORA.toISOString(),
            metodo: 'efectivo',
            montoCentavos: '140050',
            motivo: 'x',
            quien: null,
            regresoAlInventario: false,
            costoDevueltoCentavos: null,
          },
        ],
      }),
    );
    expect(etiquetas(p, 'totales').slice(0, 3)).toEqual(['Venta bruta', 'Devuelto', 'VENTA NETA']);
    expect(valor(p, 'totales', 'Devuelto')).toBe('-$1,400.50');
    expect(valor(p, 'totales', 'VENTA NETA')).toBe('$8,024.75');
    expect(valor(p, 'dinero', 'Devoluciones (1)')).toBe('$1,400.50');
    expect(valor(p, 'totales', 'Total con propinas')).toBe('$8,344.75');
  });
});

describe('UTILIDAD: sólo con costos y con datos, la regla del PDF y del Tablero', () => {
  const base = hojaDePrueba();
  it('hoy (sin recetas) NO sale', () => {
    expect(claves(papel(base))).not.toContain('utilidad');
  });

  it('sin permiso de costos (el servidor no los manda) no sale', () => {
    const r = {
      ...base.resumen,
      costoCentavos: null,
      ventaConCostoCentavos: '942525',
      ventasSinReceta: 0,
    };
    expect(claves(papel(hojaDePrueba({ verCostos: false, resumen: r })))).not.toContain('utilidad');
  });

  it('todas con receta: costo, utilidad bruta, margen y neta con la comisión de la terminal', () => {
    const r = {
      ...base.resumen,
      costoCentavos: '300000',
      ventaConCostoCentavos: '942525',
      costoConocidoCentavos: '300000',
      ventasSinReceta: 0,
    };
    const p = papel(
      hojaDePrueba({ resumen: r, negocio: { ...base.negocio, comisionTerminalBp: 360 } }),
    );
    expect(seccion(p, 'utilidad')?.titulo).toBe('UTILIDAD (estimada)');
    expect(valor(p, 'utilidad', 'Costo de ventas')).toBe('$3,000.00');
    expect(valor(p, 'utilidad', 'Utilidad bruta')).toBe('$6,425.25');
    expect(valor(p, 'utilidad', 'Margen')).toBe('68.2 %');
    // 3.6 % + IVA sobre la tarjeta con su propina: (4,859.25 + 320) × 0.0036 × 1.16 = 216.29.
    expect(valor(p, 'utilidad', 'Comisión terminal')).toBe('$216.29');
    expect(valor(p, 'utilidad', 'Utilidad neta')).toBe('$6,208.96');
    expect(etiquetas(p, 'utilidad')).not.toContain('Gastos operativos');
  });

  it('algunas sin receta: «(con costo)» y cuántas quedaron fuera', () => {
    const r = {
      ...base.resumen,
      costoCentavos: '100000',
      ventaConCostoCentavos: '207250',
      costoConocidoCentavos: '100000',
      ventasSinReceta: 1,
    };
    const p = papel(hojaDePrueba({ resumen: r }));
    // «(con costo)» va en el título: en 58 mm no cabe en cada renglón.
    expect(seccion(p, 'utilidad')?.titulo).toBe('UTILIDAD (con costo)');
    expect(valor(p, 'utilidad', 'Costo de ventas')).toBe('$1,000.00');
    expect(valor(p, 'utilidad', 'Utilidad bruta')).toBe('$1,072.50');
    // 1,072.50 / 2,072.50 = 51.749 %: 5,175 puntos base, «51.8 %», igual que el PDF.
    expect(valor(p, 'utilidad', 'Margen')).toBe('51.8 %');
    expect(valor(p, 'utilidad', 'Fuera del margen')).toBe('1 venta');
  });
});

describe('POR SURTIR: sólo si hay alertas, cinco nombres como máximo', () => {
  it('sin alertas no sale; con siete, lo crítico primero y «y 2 más»', () => {
    expect(claves(papel(hojaDePrueba()))).not.toContain('por-surtir');
    const alertas = [1, 2, 3, 4, 5, 6].map((n) => alerta(`Insumo ${String(n)}`, '8', '2'));
    const p = papel(hojaDePrueba({ alertas: [...alertas, alerta('Tortilla', '1', '2')] }));
    const s = seccion(p, 'por-surtir');
    expect(s?.titulo).toBe('POR SURTIR (7)');
    expect(etiquetas(p, 'por-surtir')).toEqual([
      'Tortilla',
      'Insumo 1',
      'Insumo 2',
      'Insumo 3',
      'Insumo 4',
      'y 2 más',
    ]);
    expect(valor(p, 'por-surtir', 'Tortilla')).toBe('queda 1 kg');
  });
});

describe('TOTALES al final, iguales a la hoja al centavo', () => {
  it('TOTAL VENTAS en grande, cuentas y promedio, total con propinas', () => {
    const h = hojaDePrueba();
    const p = papel(h);
    const t = seccion(p, 'totales');
    expect(t?.separador).toBe('grueso');
    expect(p.secciones.at(-1)?.clave).toBe('totales');
    expect(valor(p, 'totales', 'TOTAL VENTAS')).toBe(pesos(Number(h.resumen.totalCentavos)));
    expect(valor(p, 'totales', '3 cuentas · promedio')).toBe('$3,141.75');
    expect(valor(p, 'totales', 'Total con propinas')).toBe('$9,745.25');
    // Cada método, el esperado y la suma de las ventas, al centavo de la hoja.
    for (const m of h.metodos) {
      expect(valor(p, 'dinero', m.metodo[0]!.toUpperCase() + m.metodo.slice(1))).toBe(
        pesos(Number(m.ventasCentavos)),
      );
    }
    expect(valor(p, 'efectivo', 'Esperado')).toBe(pesos(Number(h.sesion.esperadoCentavos)));
    const suma = (seccion(p, 'ventas')?.renglones ?? []).reduce(
      (s, r) => s + (r.tipo === 'venta' ? r.centavos : 0),
      0,
    );
    expect(suma).toBe(Number(h.resumen.totalCentavos));
  });

  it('el día completo, sólo si cerraron varias cajas', () => {
    const delDia = {
      cajas: 2,
      tickets: 20,
      totalCentavos: '2000000',
      propinasCentavos: '0',
      metodos: [],
    };
    expect(
      valor(papel(hojaDePrueba({ ventasDelDia: delDia })), 'totales', 'Día completo (2 cajas)'),
    ).toBe('$20,000.00');
    expect(
      etiquetas(papel(hojaDePrueba({ ventasDelDia: { ...delDia, cajas: 1 } })), 'totales').join(),
    ).not.toContain('Día completo');
  });
});

describe('casos de borde', () => {
  it('0 ventas: sin ventas, meseros ni productos; el total en ceros y el efectivo', () => {
    const base = hojaDePrueba();
    const p = papel(
      hojaDePrueba({
        ventas: [],
        productos: [],
        porPersona: [],
        metodos: [],
        cancelacionesTotal: { cuantas: 0, montoCentavos: '0', perdidaCentavos: '0' },
        extras: { plantilla: 'restaurante', propinasPorMesero: [] },
        resumen: { ...base.resumen, tickets: 0, totalCentavos: '0', descuentoCentavos: '0' },
      }),
    );
    expect(claves(p)).toEqual(['efectivo', 'totales']);
    expect(valor(p, 'totales', 'TOTAL VENTAS')).toBe('$0.00');
    expect(valor(p, 'totales', '0 cuentas · promedio')).toBe('$0.00');
  });

  it('una hoja vieja (noviembre) sin pagos, cancelacionesTotal, ventasDelDia ni folioVisible imprime igual', () => {
    const base = hojaDePrueba();
    // Las ventas del fixture ya vienen sin `pagos` (DP-25), como las de una hoja vieja.
    expect(base.ventas.every((v) => v.pagos === undefined)).toBe(true);
    const vieja = sinCampos(base, 'cancelacionesTotal', 'ventasDelDia');
    const sesion = sinCampos(base.sesion, 'folioVisible');
    expect([
      'cancelacionesTotal' in vieja,
      'ventasDelDia' in vieja,
      'folioVisible' in sesion,
    ]).toEqual([false, false, false]);
    const p = papel({ ...vieja, sesion });
    expect(p.folio).toBe('CC-106');
    expect(etiquetas(p, 'dinero').join()).not.toContain('Cancelaciones');
    expect(claves(p)).toContain('totales');
  });
});
