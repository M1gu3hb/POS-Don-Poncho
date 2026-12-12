import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DP-32 · EL ESCÁNER HEREDADO DEJA SU BITÁCORA, Y LAS DOS PANTALLAS QUE ESCANEAN SE LA PIDEN.
 *
 * `BarcodeScanner.jsx` es JavaScript heredado que un test de componentes no alcanza: el contrato
 * lee su texto. La cuenta vive en `bitacora-del-escaner.ts`, que sí se prueba; esto fija que el
 * componente la llame en los puntos donde pasan las cosas.
 */

const RAIZ = process.cwd().endsWith('web') ? process.cwd() : join(process.cwd(), 'apps', 'web');
const leer = (ruta: string): string => readFileSync(join(RAIZ, ruta), 'utf8');
const ESCANER = leer('heredado/components/barcode/BarcodeScanner.jsx');
const MESERO = leer('heredado/pages/Mesero.jsx');
const COBRO = leer('heredado/pages/POS.jsx');

describe('BarcodeScanner deja su bitácora (DP-32)', () => {
  it('abre la bitácora al abrir y la cierra al cerrar, ANTES de detectar el motor', () => {
    const abre = ESCANER.indexOf('abrirBitacora(pantalla');
    const motor = ESCANER.indexOf('// Detectar motor disponible al abrir');
    expect(abre).toBeGreaterThan(0);
    expect(abre).toBeLessThan(motor);
    expect(ESCANER).toMatch(/cerrarBitacora\(bitacoraRef\.current, Date\.now\(\)\)/);
  });

  it('anota los tres motores', () => {
    for (const motor of ['native', 'zxing', 'none'])
      expect(ESCANER).toContain(`anotarMotor(bitacoraRef.current, '${motor}')`);
  });

  it('anota el fallo de la cámara donde se maneja', () => {
    const manejo = ESCANER.slice(ESCANER.indexOf('const handleCameraError'));
    expect(manejo.slice(0, 300)).toContain(
      'anotarFallo(bitacoraRef.current, falloDeLaCamara(err))',
    );
  });

  it('cada onDetected pasa por anotarLectura, de cámara y a mano', () => {
    const llamadas = ESCANER.match(/^(?!\s*\*).*onDetected\(/gm) ?? [];
    const anotadas = ESCANER.match(/anotarLectura\(bitacoraRef\.current, onDetected\(/g) ?? [];
    expect(llamadas.length).toBe(anotadas.length);
    expect(anotadas.length).toBe(2);
  });

  it('nunca manda lo que se leyó', () => {
    expect(ESCANER).not.toMatch(/cerrarBitacora\([^)]*code/i);
  });
});

describe('las pantallas que escanean la piden (DP-32)', () => {
  it('el mesero: pantalla="mesero" y el QR que no es de una mesa se contesta con false', () => {
    expect(MESERO).toMatch(/pantalla="mesero"/);
    expect(MESERO).toMatch(/no es el QR de una mesa[\s\S]{0,200}return false;/);
  });

  it('el cobro: pantalla="cobro" y el código fuera del catálogo se contesta con false', () => {
    expect(COBRO).toMatch(/pantalla="cobro"/);
    expect(COBRO).toMatch(/productoDelCodigo\(codigo\) === null \? false : undefined/);
  });
});
