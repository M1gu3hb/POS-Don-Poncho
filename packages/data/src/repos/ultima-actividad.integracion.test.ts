import { afterAll, describe, expect, it } from 'vitest';

import { cerrarDb, obtenerDb, type Transaccion } from '../cliente.ts';
import { escribirAuditoria, ultimoRegistroDeAuditoria } from './comandos.ts';

/**
 * DP-35 · La señal de «hay gente trabajando» que lee cada aparato en su pulso. Todo pasa dentro de
 * una transacción que se deshace: la auditoría no se borra.
 */

class Deshacer extends Error {}

async function enUnaTransaccionQueSeDeshace(
  prueba: (tx: Transaccion, organizacionId: string) => Promise<void>,
): Promise<void> {
  await expect(
    obtenerDb()
      .transaction()
      .execute(async (tx) => {
        const id = crypto.randomUUID();
        await tx
          .insertInto('organizaciones')
          .values({
            id,
            nombre: 'Prueba del pulso',
            slug: `pulso-${id.slice(0, 8)}`,
            paquete: 'restaurante',
            giro: 'restaurante',
          })
          .execute();
        await prueba(tx, id);
        throw new Deshacer();
      }),
  ).rejects.toBeInstanceOf(Deshacer);
}

const registrar = async (tx: Transaccion, organizacionId: string, en: string, payload = {}) => {
  const correlationId = crypto.randomUUID();
  await escribirAuditoria(tx, {
    organizacionId,
    identidadId: null,
    terminalId: null,
    accion: 'prueba.pulso',
    entidad: 'prueba',
    entidadId: null,
    payload,
    correlationId,
  });
  // `now()` es el mismo en toda la transacción: la fecha se fija para poder distinguirlos.
  await tx
    .updateTable('auditoria')
    .set({ created_at: new Date(en) })
    .where('correlation_id', '=', correlationId)
    .execute();
};

afterAll(cerrarDb);

describe('ultimoRegistroDeAuditoria contra Postgres', () => {
  it('es el último que sí se hizo: lo denegado y lo que falló no cuentan', async () => {
    await enUnaTransaccionQueSeDeshace(async (tx, org) => {
      await registrar(tx, org, '2090-01-01T10:00:00Z');
      expect((await ultimoRegistroDeAuditoria(tx, org))?.toISOString()).toBe(
        '2090-01-01T10:00:00.000Z',
      );
      await registrar(tx, org, '2090-01-01T11:00:00Z', { resultado: 'denegado' });
      await registrar(tx, org, '2090-01-01T11:00:01Z', { resultado: 'error' });
      expect((await ultimoRegistroDeAuditoria(tx, org))?.toISOString()).toBe(
        '2090-01-01T10:00:00.000Z',
      );
    });
  });

  it('no ve lo de otro negocio', async () => {
    await enUnaTransaccionQueSeDeshace(async (tx, org) => {
      await registrar(tx, org, '2090-01-01T10:00:00Z');
      expect(await ultimoRegistroDeAuditoria(tx, crypto.randomUUID())).toBeNull();
    });
  });
});
