import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** Recorre `apps/web` entero: bajo la carga de la suite, 5 s no alcanzan. */
const LEE_EL_DISCO = 30_000;

/**
 * DP-33 · UN AVISO QUE NADIE MONTA NO AVISA.
 *
 * DP-31 hizo `AvisoDelCorteDelDia` —«haz el corte de hoy antes de irte», desde las 17:00— con su
 * regla y sus pruebas, y se desplegó sin que ninguna pantalla lo pintara: el 12-12 la caja del
 * domingo seguía sin corte y el aviso nunca había salido. Las pruebas de la regla pasaban porque
 * probaban la regla, no que alguien la enseñara.
 *
 * Qué se mira:
 *   · cada aviso de `apps/web/src/caja` (un `.tsx` que exporta un componente `Aviso…`) lo importa y
 *     lo pinta al menos otro archivo de `apps/web` que no sea prueba;
 *   · la pantalla de inicio del cajero (`restaurante/Caja.tsx`) pinta el aviso del corte del día
 *     con la hora en que abrió SU caja y apagado cuando la caja ya es de otro día (de ésa avisa
 *     `AvisoDeCortePendiente`, más fuerte).
 */

const CAJA = dirname(fileURLToPath(import.meta.url));
const SRC = dirname(CAJA);
const WEB = dirname(SRC);

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    if (nombre === 'node_modules' || nombre === '.next') return [];
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(nombre) && !nombre.includes('.test.') ? [ruta] : [];
  });
}

/** El código sin comentarios: un componente nombrado en un comentario no se monta. */
function sinComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function componentesExportados(codigo: string): readonly string[] {
  const limpio = sinComentarios(codigo);
  return [...limpio.matchAll(/export\s+function\s+([A-Z]\w*)/g)].map((h) => h[1] ?? '');
}

export function loImporta(codigo: string, componente: string, modulo: string): boolean {
  const limpio = sinComentarios(codigo);
  const desde = new RegExp(
    `import\\s*\\{[^}]*\\b${componente}\\b[^}]*\\}\\s*from\\s*'[^']*${modulo}(\\.tsx)?'`,
  );
  return desde.test(limpio) && new RegExp(`<${componente}\\b`).test(limpio);
}

describe('los avisos de la caja se pintan en alguna pantalla', () => {
  it('reconoce un import con su etiqueta, y no uno sin pintar', () => {
    const montado = `import { Aviso } from '~/caja/Aviso';\nexport function P() { return <Aviso />; }`;
    expect(loImporta(montado, 'Aviso', 'Aviso')).toBe(true);
    expect(loImporta(`import { Aviso } from '~/caja/Aviso';`, 'Aviso', 'Aviso')).toBe(false);
    expect(loImporta(`// import { Aviso } from '~/caja/Aviso';\n<Aviso />`, 'Aviso', 'Aviso')).toBe(
      false,
    );
    expect(
      componentesExportados('export function AvisoX() {}\nexport function regla() {}'),
    ).toEqual(['AvisoX']);
  });

  it(
    'cada aviso de caja/ lo monta otro archivo',
    () => {
      const todos = archivos(WEB);
      const huerfanos: string[] = [];
      for (const ruta of archivos(CAJA).filter((r) => r.endsWith('.tsx'))) {
        const modulo = basename(ruta, '.tsx');
        const avisos = componentesExportados(readFileSync(ruta, 'utf8')).filter((c) =>
          c.startsWith('Aviso'),
        );
        for (const componente of avisos) {
          const montado = todos.some(
            (otro) => otro !== ruta && loImporta(readFileSync(otro, 'utf8'), componente, modulo),
          );
          if (!montado) huerfanos.push(`${modulo}.tsx · ${componente}`);
        }
      }
      expect(huerfanos).toEqual([]);
    },
    LEE_EL_DISCO,
  );

  it('la Caja pinta el aviso del corte de hoy con SU caja', () => {
    const caja = sinComentarios(readFileSync(join(SRC, 'restaurante', 'Caja.tsx'), 'utf8'));
    const aviso = /<AvisoDelCorteDelDia\b([\s\S]*?)\/>/.exec(caja)?.[1] ?? '';
    expect(aviso).toMatch(/abiertaEn=\{turno\.abiertaEn\}/);
    expect(aviso).toMatch(/pendienteDeOtroDia=\{pendienteDeCorte !== null\}/);
    expect(aviso).toMatch(/horaCambioDeDia/);
    expect(aviso).toMatch(/cierre-diario-y-arqueo/);
    // `caja.estado` ya devuelve las dos (`packages/app/src/caja/consulta.ts`); el tipo las declara.
    const resumen = /interface ResumenDeTurno \{([\s\S]*?)\n\}/.exec(caja)?.[1] ?? '';
    expect(resumen).toMatch(/abiertaEn\?: string \| null;/);
    expect(resumen).toMatch(/horaCambioDeDia\?: string;/);
  });
});
