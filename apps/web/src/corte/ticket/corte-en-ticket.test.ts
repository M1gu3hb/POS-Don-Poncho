import { describe, expect, it } from 'vitest';

import {
  claves,
  detalle,
  etiquetas,
  hojaDePrueba,
  papel,
  producto,
  seccion,
  todoElTexto,
  valor,
  venta,
} from './hoja-de-prueba.ts';
import {
  medidasDelRollo,
  mesaCorta,
  pagoCorto,
  recortar,
  recortarConCuenta,
  valorEnTexto,
} from './renglones-del-papel.ts';

/**
 * DP-27 · EL CORTE EN EL ROLLO (1 de 2): una prueba por cada regla de la Parte 4 del encargo. Arriba,
 * sin conteo, el efectivo, las ventas, los nombres largos, los meseros y los productos. El papel sale
 * de la hoja del servidor y de nada más; lo que no hay, no sale; y lo que sale, al centavo.
 */
describe('arriba: lo básico del corte', () => {
  it('negocio, «CORTE DE CAJA», folio, aparato, abrió/cerró/impreso en hora de la CDMX', () => {
    const p = papel(hojaDePrueba());
    expect(p.negocio).toBe('La Tradicional Barbacoa de Don Poncho');
    expect(p.titulo).toBe('CORTE DE CAJA');
    expect(p.folio).toBe('CC-106');
    expect(p.aparato).toBe('Aparato 32');
    expect(p.encabezado).toEqual([
      'Abrió sáb 5 dic 10:39 · Dueño',
      'Cerró dom 6 dic 11:13 · Dueño',
      'Impreso dom 6 dic 11:14',
    ]);
    expect(p.nota).toBeNull();
    expect(p.sinConteo).toBe(false);
    expect(p.pie).toEqual(['Firma: ____________________', 'Documento interno']);
    expect(todoElTexto(p)).not.toMatch(/morphiq/i);
  });

  it('el orden: ventas, meseros, productos, dinero, efectivo y los totales al final', () => {
    expect(claves(papel(hojaDePrueba()))).toEqual([
      'ventas',
      'por-mesero',
      'propinas-por-mesero',
      'productos',
      'dinero',
      'efectivo',
      'totales',
    ]);
  });

  it('la nota de cierre, recortada a lo que caben dos renglones', () => {
    const larga = 'Se fue la luz a las 3 y el terminal no pasó tarjetas; '.repeat(4);
    const s = hojaDePrueba().sesion;
    const p = papel(hojaDePrueba({ sesion: { ...s, notasCierre: larga } }));
    expect(Array.from(p.nota ?? '').length).toBeLessThanOrEqual(medidasDelRollo(80).nota);
    expect(p.nota?.endsWith('…')).toBe(true);
  });
});

describe('sin conteo (DP-26)', () => {
  const s = hojaDePrueba().sesion;
  const p = papel(
    hojaDePrueba({
      sesion: { ...s, contadoCentavos: '0', retiradoCentavos: null, diferenciaCentavos: null },
    }),
  );
  it('recuadro arriba, y contado y diferencia dicen «Sin conteo», nunca $0.00', () => {
    expect(p.sinConteo).toBe(true);
    expect(valor(p, 'efectivo', 'Contado')).toBe('Sin conteo');
    expect(valor(p, 'efectivo', 'DIFERENCIA')).toBe('Sin conteo');
    expect(detalle(p, 'efectivo', 'DIFERENCIA')).toBeUndefined();
    expect(valor(p, 'efectivo', 'Esperado')).toBe('$9,316.00');
    expect(valor(p, 'efectivo', 'Se dejó en caja')).toBeUndefined();
  });
});

describe('EFECTIVO EN CAJA: el bloque que más importa', () => {
  it('la cascada con las etiquetas de MOVIMIENTO, esperado, contado y la DIFERENCIA en grande', () => {
    const p = papel(hojaDePrueba());
    expect(etiquetas(p, 'efectivo')).toEqual([
      'Fondo de apertura',
      'Ventas en efectivo (4)',
      'Esperado',
      'Contado',
      'DIFERENCIA',
      'Se dejó en caja',
    ]);
    expect(valor(p, 'efectivo', 'Fondo de apertura')).toBe('$5,000.00');
    expect(valor(p, 'efectivo', 'Contado')).toBe('$10,000.00');
    expect(valor(p, 'efectivo', 'DIFERENCIA')).toBe('+$684.00');
    expect(detalle(p, 'efectivo', 'DIFERENCIA')).toBe('(sobra)');
    expect(valor(p, 'efectivo', 'Se dejó en caja')).toBe('$5,000.00');
    const dif = seccion(p, 'efectivo')?.renglones.find(
      (r) => r.tipo === 'par' && r.etiqueta === 'DIFERENCIA',
    );
    expect(dif?.tipo === 'par' && dif.grande).toBe(true);
  });

  it('lo que falta, lo que cuadra, la diferencia de apertura y los retiros con su signo', () => {
    const s = hojaDePrueba().sesion;
    const falta = papel(hojaDePrueba({ sesion: { ...s, diferenciaCentavos: '-850875' } }));
    expect(valor(falta, 'efectivo', 'DIFERENCIA')).toBe('-$8,508.75');
    expect(detalle(falta, 'efectivo', 'DIFERENCIA')).toBe('(falta)');
    const cuadra = papel(hojaDePrueba({ sesion: { ...s, diferenciaCentavos: '0' } }));
    expect(valor(cuadra, 'efectivo', 'DIFERENCIA')).toBe('$0.00');
    expect(detalle(cuadra, 'efectivo', 'DIFERENCIA')).toBe('(cuadra)');
    const otra = papel(
      hojaDePrueba({
        sesion: { ...s, fondoInicialCentavos: '450000' },
        movimientos: [
          { tipo: 'apertura', montoCentavos: '450000', cuantos: 1 },
          { tipo: 'retiro', montoCentavos: '-200000', cuantos: 2 },
          { tipo: 'ajuste', montoCentavos: '0', cuantos: 1 },
        ],
      }),
    );
    expect(valor(otra, 'efectivo', 'Diferencia de apertura')).toBe('-$500.00');
    // De más en la apertura: con su «+», como la DIFERENCIA (la mutación sin signo lo dejaba pasar).
    const deMas = papel(hojaDePrueba({ sesion: { ...s, fondoInicialCentavos: '550000' } }));
    expect(valor(deMas, 'efectivo', 'Diferencia de apertura')).toBe('+$500.00');
    expect(valor(otra, 'efectivo', 'Retiros (2)')).toBe('-$2,000.00');
    // Un ajuste de cero (el cajón abierto sin venta) no es un renglón.
    expect(etiquetas(otra, 'efectivo')).not.toContain('Ajustes');
  });
});

describe('VENTAS: una por renglón, en el orden del cobro', () => {
  it('folio, mesa o LLV, quién atendió, la forma de pago (MIX si fueron varias) y el total', () => {
    const v = seccion(papel(hojaDePrueba()), 'ventas');
    expect(v?.titulo).toBe('VENTAS (3)');
    expect(v?.renglones).toEqual([
      {
        tipo: 'venta',
        folio: 'A-1136',
        mesa: 'M4',
        atendio: 'Emilio',
        pago: 'EF',
        centavos: 121250,
      },
      { tipo: 'venta', folio: 'A-1137', mesa: 'M9', atendio: 'luz', pago: 'TAR', centavos: 86000 },
      {
        tipo: 'venta',
        folio: 'A-1138',
        mesa: 'LLV',
        atendio: 'Alan',
        pago: 'MIX',
        centavos: 735275,
      },
    ]);
  });

  it('en 58 mm lo primero que se cae es la mesa', () => {
    const v = seccion(papel(hojaDePrueba(), 58), 'ventas');
    expect(v?.renglones.every((r) => r.tipo === 'venta' && r.mesa === null)).toBe(true);
  });

  it('el tope de 500 del servidor: «se muestran N de M»', () => {
    const quinientas = Array.from({ length: 500 }, (_, i) =>
      venta(`A-${String(2000 + i)}`, 'Mesa 1', 'aqui', 'Emilio', '10000', 'efectivo'),
    );
    const base = hojaDePrueba();
    const p = papel(
      hojaDePrueba({ ventas: quinientas, resumen: { ...base.resumen, tickets: 612 } }),
    );
    const v = seccion(p, 'ventas');
    expect(v?.titulo).toBe('VENTAS (612)');
    expect(v?.renglones.at(-1)).toEqual({ tipo: 'linea', texto: 'se muestran 500 de 612' });
    expect(v?.renglones.length).toBe(501);
  });

  it('las formas de pago cortas y las mesas cortas', () => {
    expect(
      [
        'efectivo',
        'tarjeta',
        'transferencia',
        'tarjeta + tarjeta',
        'efectivo + transferencia',
        null,
      ].map(pagoCorto),
    ).toEqual(['EF', 'TAR', 'TRF', 'TAR', 'MIX', '—']);
    expect(mesaCorta('Mesa 12', 'aqui')).toBe('M12');
    expect(mesaCorta('Terraza 2', 'aqui')).toBe('T2');
    expect(mesaCorta(null, 'llevar')).toBe('LLV');
    expect(mesaCorta('Mesa 4', 'llevar')).toBe('LLV');
    expect(mesaCorta('Jardín', 'aqui')).toBe('Jar…');
  });
});

describe('nombres largos, con acentos y ñ: nada parte un renglón', () => {
  it('se recortan con «…» contando letras, no bytes', () => {
    const largo = 'María de los Ángeles Íñiguez Peña';
    const base = hojaDePrueba();
    for (const ancho of [58, 80] as const) {
      const m = medidasDelRollo(ancho);
      const p = papel(
        hojaDePrueba({
          ventas: [venta('A-1', 'Mesa 1', 'aqui', largo, '100', 'efectivo')],
          productos: [
            producto(`Barbacoa de borrego en penca de maguey con consomé ${largo}`, '1', 'pieza'),
          ],
          porPersona: [{ ...base.porPersona[0]!, nombre: largo }],
        }),
        ancho,
      );
      const v = seccion(p, 'ventas')?.renglones[0];
      expect(v?.tipo === 'venta' && Array.from(v.atendio).length).toBeLessThanOrEqual(m.atendio);
      expect(v?.tipo === 'venta' && v.atendio.endsWith('…')).toBe(true);
      const prod = etiquetas(p, 'productos')[0] ?? '';
      expect(Array.from(prod).length).toBe(m.producto);
      for (const s of p.secciones) {
        for (const r of s.renglones) {
          if (r.tipo === 'par')
            expect(Array.from(r.etiqueta).length).toBeLessThanOrEqual(m.etiqueta);
        }
      }
    }
    expect(recortar('Ñandú', 10)).toBe('Ñandú');
    expect(recortar('Ñandú añejo', 6)).toBe('Ñandú…');
    // La cuenta del final se queda; un paréntesis que no es cuenta se recorta como lo demás.
    expect(recortarConCuenta('Ventas en efectivo (12)', 20)).toBe('Ventas en efec… (12)');
    expect(recortarConCuenta('Día completo (2 cajas)', 22)).toBe('Día completo (2 cajas)');
    expect(recortarConCuenta('Pérdida (ya preparado)', 20)).toBe('Pérdida (ya prepara…');
    const muchos = hojaDePrueba({
      movimientos: [{ tipo: 'propina', montoCentavos: '12000', cuantos: 12 }],
    });
    expect(etiquetas(papel(muchos, 58), 'efectivo')[0]).toBe('Propina en efect… (12)');
  });
});

describe('POR MESERO y PROPINAS POR MESERO', () => {
  it('un renglón por persona con sus cuentas e importe; propinas sólo si hubo', () => {
    const p = papel(hojaDePrueba());
    const emilio = seccion(p, 'por-mesero')?.renglones[0];
    expect(emilio).toEqual({
      tipo: 'par',
      etiqueta: 'Emilio',
      detalle: '1 cuenta',
      valor: { tipo: 'pesos', centavos: 121250 },
    });
    expect(valor(p, 'propinas-por-mesero', 'luz')).toBe('$120.00');
  });
});

describe('PRODUCTOS: el más vendido primero, sin importes', () => {
  it('nombre y cantidad; la unidad sólo si no son piezas', () => {
    const p = papel(hojaDePrueba());
    expect(
      seccion(p, 'productos')?.renglones.map((r) =>
        r.tipo === 'par' ? [r.etiqueta, valorEnTexto(r.valor)] : [],
      ),
    ).toEqual([
      ['Consomé de carnero', '21'],
      ['Café de olla', '20'],
      ['Barbacoa de horno', '3.25 kg'],
    ]);
  });

  it('el inventario gastado NUNCA sale, aunque el servidor lo mande', () => {
    const p = papel(
      hojaDePrueba({
        insumos: [
          {
            nombre: 'Carne de borrego',
            cantidad: '12',
            unidad: 'kg',
            costoUnitarioCentavos: '1',
            costoCentavos: '1',
            tipoInsumo: 'x',
          },
        ],
      }),
    );
    expect(todoElTexto(p)).not.toContain('Carne de borrego');
  });
});
