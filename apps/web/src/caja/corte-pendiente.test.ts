import { describe, expect, it } from 'vitest';

import {
  cuerpoDelCorteSinConteo,
  esCajaPendienteDeCorte,
  leerPendienteDeCorte,
  queSeOfrece,
  type PendienteDeCorte,
} from './corte-pendiente.ts';

const base: PendienteDeCorte = {
  sesionCajaId: 's1',
  nombreDeLaCaja: 'Caja 1',
  dia: '2026-11-22',
  abiertaEn: '2026-11-22T20:00:00.000Z',
  aviso: 'La Caja 1 sigue abierta desde el domingo 22-11. Haz su corte antes de cobrar.',
  enEstaTerminal: true,
  puedoTraerla: false,
};

describe('leerPendienteDeCorte', () => {
  it('lee el dato del servidor', () => {
    expect(leerPendienteDeCorte({ abierta: true, pendienteDeCorte: base })).toEqual(base);
  });
  it('null si no viene, es null o está mal formado', () => {
    expect(leerPendienteDeCorte({ abierta: true })).toBeNull();
    expect(leerPendienteDeCorte({ pendienteDeCorte: null })).toBeNull();
    expect(leerPendienteDeCorte({ pendienteDeCorte: { sesionCajaId: 's1' } })).toBeNull();
    expect(leerPendienteDeCorte(undefined)).toBeNull();
  });
});

describe('esCajaPendienteDeCorte', () => {
  it('reconoce el ErrorApi y el error heredado', () => {
    expect(esCajaPendienteDeCorte({ error: { datos: { regla: 'CAJA_PENDIENTE_DE_CORTE' } } })).toBe(
      true,
    );
    expect(esCajaPendienteDeCorte({ datos: { regla: 'CAJA_PENDIENTE_DE_CORTE' } })).toBe(true);
    expect(esCajaPendienteDeCorte({ datos: { regla: 'ORDEN_NO_EDITABLE' } })).toBe(false);
    expect(esCajaPendienteDeCorte(new Error('x'))).toBe(false);
    expect(esCajaPendienteDeCorte(null)).toBe(false);
  });
});

describe('queSeOfrece', () => {
  it('la de esta terminal se corta', () => {
    expect(queSeOfrece(base)).toBe('corte');
  });
  it('la de otra terminal se trae si se puede, y si no se avisa', () => {
    expect(queSeOfrece({ ...base, enEstaTerminal: false, puedoTraerla: true })).toBe(
      'traer-y-cortar',
    );
    expect(queSeOfrece({ ...base, enEstaTerminal: false, puedoTraerla: false })).toBe('avisar');
  });
});

describe('cuerpoDelCorteSinConteo', () => {
  it('es el cuerpo del contrato', () => {
    expect(cuerpoDelCorteSinConteo('tok')).toEqual({
      efectivoContadoCentavos: 0,
      sinConteo: true,
      autorizacion: 'tok',
      notas: 'Corte sin conteo',
    });
  });
});
