/**
 * DP-27 · EL ARNÉS DEL CORTE EN EL ROLLO. Corre DENTRO del navegador de la prueba, con lo MISMO
 * que usa la app: `corteEnTicket` (qué sale) y `CorteEnTicket` (cómo se pinta), y el camino de
 * impresión de siempre (`dibujarPieza` → 1 bit → `armarTrabajo`). La hoja es la de las pruebas
 * unitarias (`hoja-de-prueba.ts`), con tantas ventas y productos como pida el caso.
 */
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { corteEnTicket } from '~/corte/ticket/corte-en-ticket';
import { CorteEnTicket } from '~/corte/ticket/CorteEnTicket';
import { alerta, hojaDePrueba, producto, venta } from '~/corte/ticket/hoja-de-prueba';
import { ponerPie } from '~/impresion/termico/decorar';
import { dibujarPieza } from '~/impresion/termico/dibujar-elemento';
import { perfilPorOmision } from '~/impresion/termico/perfil';
import { pieDeLaCopia } from '~/impresion/termico/estilo';
import { aBase64, armarTrabajo } from '~/impresion/termico/trabajo';

const AHORA = new Date('2026-12-06T17:14:00.000Z');
const PAGOS = ['efectivo', 'tarjeta', 'transferencia', 'efectivo + tarjeta'];
const LARGO = 'María de los Ángeles Íñiguez Peña';

/** La hoja del caso: la del domingo, o con `ventas` y `productos` de relleno. */
function hojaDelCaso(caso) {
  const base = hojaDePrueba();
  const cambios = {};
  if (caso.ventas !== undefined) {
    cambios.ventas = Array.from({ length: caso.ventas }, (_, i) =>
      venta(
        `A-${String(1000 + i)}`,
        i % 3 === 0 ? null : `Mesa ${String((i % 14) + 1)}`,
        i % 3 === 0 ? 'llevar' : 'aqui',
        caso.nombresLargos ? LARGO : ['Emilio', 'luz', 'Alan'][i % 3],
        String(12_550 + i * 731),
        PAGOS[i % PAGOS.length],
      ),
    );
    cambios.resumen = { ...base.resumen, tickets: caso.ventas };
  }
  if (caso.productos !== undefined) {
    cambios.productos = Array.from({ length: caso.productos }, (_, i) =>
      producto(
        caso.nombresLargos
          ? `Barbacoa de borrego en penca con consomé ${String(i)}`
          : `Producto ${String(i + 1)}`,
        String(caso.productos - i),
        i % 4 === 0 ? 'kg' : 'pieza',
      ),
    );
  }
  if (caso.conAlertas) {
    cambios.alertas = [1, 2, 3, 4, 5, 6, 7].map((n) => alerta(`Insumo ${String(n)}`, '1', '2'));
  }
  if (caso.sinConteo) {
    cambios.sesion = {
      ...base.sesion,
      contadoCentavos: '0',
      retiradoCentavos: null,
      diferenciaCentavos: null,
    };
  }
  if (caso.nombresLargos) {
    cambios.porPersona = base.porPersona.map((p) => ({ ...p, nombre: LARGO }));
  }
  return hojaDePrueba(cambios);
}

const papelDe = (caso) => corteEnTicket(hojaDelCaso(caso), AHORA, caso.papelMm);
const perfilDe = (caso) => perfilPorOmision(caso.papelMm, { conexion: 'red', host: '192.0.2.1' });

let raiz = null;

/**
 * Pinta el corte como en pantalla (`#en-pantalla`) y en puntos (`#en-puntos`), y mide cada
 * renglón: cuántos se parten en dos, cuántos se salen del papel y cuántos cortó la letra.
 */
export function montarElCorte(caso) {
  if (raiz !== null) raiz.unmount();
  document.body.innerHTML =
    '<div id="en-pantalla"></div><div id="en-puntos" style="position:absolute;left:0;top:0;background:#fff"></div>';
  const enPantalla = createRoot(document.getElementById('en-pantalla'));
  const enPuntos = createRoot(document.getElementById('en-puntos'));
  const papel = papelDe(caso);
  flushSync(() => {
    enPantalla.render(<CorteEnTicket papel={papel} />);
    enPuntos.render(<CorteEnTicket papel={papel} soloLienzo />);
  });
  raiz = {
    unmount() {
      enPantalla.unmount();
      enPuntos.unmount();
    },
  };
  const lienzo = document.querySelector('#en-puntos [data-lienzo-termico]');
  const caja = lienzo.getBoundingClientRect();
  const renglones = Array.from(lienzo.querySelectorAll('[data-renglon]'));
  const enDos = renglones.filter((r) => {
    if (r.hasAttribute('data-grande')) return false;
    const letra = Number.parseFloat(getComputedStyle(r).fontSize);
    return r.getBoundingClientRect().height > letra * 1.9;
  });
  const piezas = Array.from(lienzo.querySelectorAll('[data-renglon] > span'));
  const fuera = piezas.filter((s) => {
    const r = s.getBoundingClientRect();
    return r.left < caja.left - 0.5 || r.right > caja.right + 0.5;
  });
  const recortadas = piezas.filter((s) => s.scrollWidth > s.clientWidth + 1);
  const marco = document.querySelector('#en-pantalla .ticket-printable');
  return {
    ancho: Math.round(caja.width),
    alto: Math.ceil(caja.height),
    documento: marco.getAttribute('data-documento'),
    texto: lienzo.textContent ?? '',
    renglones: renglones.length,
    enDos: enDos.map((r) => r.textContent),
    fuera: fuera.map((s) => s.textContent),
    recortadas: recortadas.map((s) => s.textContent),
  };
}

/** Lo que haría la app con el corte: una pieza por copia, cada una con su pie del corte. */
export async function imprimirElCorte(caso) {
  const perfil = perfilDe(caso);
  const total = caso.copias ?? 1;
  const lienzo = document.querySelector('#en-pantalla [data-lienzo-termico]');
  const pies = [];
  const piezas = Array.from({ length: total }, (_, i) => ({
    nodo: lienzo,
    preparar(copia) {
      const pie = pieDeLaCopia(i + 1, total, 'corte');
      if (pie !== null) ponerPie(copia, pie, caso.papelMm);
      pies.push(copia.lastElementChild?.textContent ?? '');
    },
  }));
  const mapas = [];
  const avisos = [];
  for (const pieza of piezas) {
    const dibujado = await dibujarPieza(pieza, { puntos: perfil.puntos, umbral: perfil.umbral });
    mapas.push(dibujado.mapa);
    avisos.push(...dibujado.avisos);
  }
  return {
    base64: aBase64(armarTrabajo(perfil, mapas)),
    puntos: perfil.puntos,
    lineasAntesDelCorte: perfil.lineasAntesDelCorte,
    avisos,
    pies,
    mapas: mapas.map((m) => ({ ancho: m.ancho, alto: m.alto, base64: aBase64(m.puntos) })),
  };
}
