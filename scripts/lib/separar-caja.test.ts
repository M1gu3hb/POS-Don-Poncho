import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  FIN_DEL_TEXTO,
  MARCA_DE_ENSAYO,
  diaLiteral,
  huellaDelTexto,
  sqlDeLaSeparacion,
  textoLiteral,
  uuidLiteral,
} from './separar-caja.mjs';

const DATOS = {
  organizacionId: '617ec3ad-cdc5-46d4-8d71-a1ed479c496b',
  sesionId: 'be4ca3f6-8def-4c44-8d1e-a3b7e1dbf959',
  dia: '2026-11-28',
  persona: 'Miguel · Morphiq',
};
const sinEspacios = (t: string): string => t.replace(/\s+/g, ' ').trim();

describe('DP-26 · el SQL de separar una caja olvidada', () => {
  it('es ensayo por omisión y termina con el error que revierte todo', () => {
    const { sql } = sqlDeLaSeparacion(DATOS);
    expect(sql).toContain('v_ensayo      constant boolean     := true;');
    expect(sql).toContain(`raise exception '${MARCA_DE_ENSAYO} %', v_reporte::text;`);
    expect(sqlDeLaSeparacion({ ...DATOS, ensayo: false }).sql).toContain(
      'v_ensayo      constant boolean     := false;',
    );
  });

  it('toma el folio con las MISMAS dos sentencias de tomarFolio (repos/folios.ts)', () => {
    const folios = sinEspacios(
      readFileSync(join(__dirname, '../../packages/data/src/repos/folios.ts'), 'utf8'),
    );
    const sql = sinEspacios(sqlDeLaSeparacion(DATOS).sql);
    // Las de tomarFolio, con sus parámetros en el lugar de los de este bloque.
    expect(folios).toContain(
      'insert into folios (organizacion_id, sucursal_id, serie, siguiente) values (${organizacionId}, ${sucursalId}, ${serie}, 1) on conflict (organizacion_id, sucursal_id, serie) do nothing',
    );
    expect(sql).toContain(
      'insert into folios (organizacion_id, sucursal_id, serie, siguiente) values (v_org, s.sucursal_id, s.serie, 1) on conflict (organizacion_id, sucursal_id, serie) do nothing',
    );
    expect(folios).toContain(
      'update folios set siguiente = siguiente + 1 where organizacion_id = ${organizacionId} and sucursal_id = ${sucursalId} and serie = ${serie} returning siguiente - 1 as siguiente',
    );
    expect(sql).toContain(
      'update folios set siguiente = siguiente + 1 where organizacion_id = v_org and sucursal_id = s.sucursal_id and serie = s.serie returning siguiente - 1 into v_folio',
    );
  });

  it('el esperado es el arqueo de arqueoDeSesion: la suma de movimientos_caja de la sesión', () => {
    const caja = readFileSync(join(__dirname, '../../packages/data/src/repos/caja.ts'), 'utf8');
    expect(caja).toContain('efectivoEsperadoCentavos: aBigint(movimientos?.suma)');
    expect(sinEspacios(sqlDeLaSeparacion(DATOS).sql)).toContain(
      'select coalesce(sum(m.monto_centavos), 0) into v_esperado from movimientos_caja m where m.organizacion_id = v_org and m.sesion_caja_id = v_nueva',
    );
  });

  it('lleva su huella, y la huella cambia con una sola letra', () => {
    const { sql } = sqlDeLaSeparacion(DATOS);
    const huella = /v_huella\s+constant text\s+:= '([0-9a-f]{32})'/.exec(sql)?.[1] ?? '';
    expect(huella).toMatch(/^[0-9a-f]{32}$/);
    const sinHuella = (t: string): string => t.replaceAll(huella, '__HUELLA_DEL_TEXTO__');
    expect(huellaDelTexto(sinHuella(sql))).toBe(huella);
    // El comentario que el canal SQL agrega al final no cuenta…
    expect(huellaDelTexto(sinHuella(`${sql}\n-- source: POST /mcp\n`))).toBe(huella);
    // …pero una letra de antes, sí.
    expect(huellaDelTexto(sinHuella(sql.replace('Sin conteo', 'Con conteo')))).not.toBe(huella);
    expect(sql.split(FIN_DEL_TEXTO)).toHaveLength(2);
  });

  it('no deja pasar nada que no tenga forma', () => {
    expect(() => uuidLiteral("x'; drop table pagos; --", '--sesion')).toThrow();
    expect(() => diaLiteral('2026-02-30')).toThrow();
    expect(() => diaLiteral('28-11-2026')).toThrow();
    expect(textoLiteral("O'Higgins")).toBe("'O''Higgins'");
    expect(() => sqlDeLaSeparacion({ ...DATOS, persona: ' ' })).toThrow();
  });
});
