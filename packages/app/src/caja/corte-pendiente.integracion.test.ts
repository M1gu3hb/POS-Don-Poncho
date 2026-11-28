import type { Ambito, Resultado } from '@morphiqpos/contracts';
import { obtenerDb } from '@morphiqpos/data';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { firmarAutorizacion, type CargaDeAutorizacion } from '../identidad/supervisor.ts';
import { comando } from '../produccion.ts';
import { abrirCajaReal, clave, exigirOk, sembrarCompanero } from '../pruebas/negocio-real.ts';
import {
  PRECIO_ARRACHERA,
  ambitoDeCaja,
  cobrarExacto,
  sembrarSalon,
  sentarYPedir,
  type Salon,
} from '../restaurante/pruebas/salon-real.ts';
import { estadoDeCaja } from './consulta.ts';
import { fijarAjustesDelCorte } from './corte-de-la-caja.ts';
import { cerrarCaja } from './sesion.ts';

/**
 * DP-26 · EL CANDADO DEL CORTE PENDIENTE, contra Postgres.
 *
 * El 22-11 la Caja 1 de Don Poncho se abrió, nadie hizo su corte, y el 28-11 se siguió cobrando en
 * ella. Una caja abierta en un día de trabajo anterior (05:00 de la CDMX) no cobra hasta su corte;
 * el corte normal cuenta, y el corte SIN conteo lo autoriza un PIN de mando de un solo uso.
 */

const SECRETO = 'secreto_de_integracion_del_corte_pendiente_2026';
vi.mock('@morphiqpos/contracts', async (original) => ({
  ...(await original<typeof import('@morphiqpos/contracts')>()),
  validarEntorno: () => ({ SESSION_SECRET: SECRETO }),
}));

const POR_COMANDOS = 120_000;
const UN_DIA = 24 * 60 * 60 * 1000;

let salon: Salon;
let cajera: Ambito;
let gerenteId = '';

beforeAll(async () => {
  salon = await sembrarSalon({ nombre: 'Fonda de la caja olvidada', mesas: 3, terminales: 1 });
  const cajeraId = await sembrarCompanero(salon.negocio, { nombre: 'Ale', rol: 'cajero' });
  gerenteId = await sembrarCompanero(salon.negocio, { nombre: 'La Gerente', rol: 'gerente' });
  cajera = { ...ambitoDeCaja(salon), rol: 'cajero', empleoId: cajeraId };
}, POR_COMANDOS);

/** La caja de este aparato, abierta hace `dias` días (como la del domingo 22-11). */
async function cajaDeHaceDias(dias: number): Promise<string> {
  const sesionId = await abrirCajaReal(cajera, 100_000);
  await obtenerDb()
    .updateTable('sesiones_caja')
    .set({ abierta_en: new Date(Date.now() - dias * UN_DIA) })
    .where('id', '=', sesionId)
    .execute();
  return sesionId;
}

function firma(para: NonNullable<CargaDeAutorizacion['para']>, n = clave()): string {
  return firmarAutorizacion(
    {
      org: salon.negocio.organizacionId,
      supervisor: gerenteId,
      rol: 'gerente',
      solicita: cajera.empleoId,
      exp: Math.floor(Date.now() / 1000) + 120,
      n,
      para,
    },
    SECRETO,
  );
}

function cortarSinConteo(autorizacion?: string): Promise<Resultado<unknown>> {
  return comando(cerrarCaja, {
    entrada: {
      efectivoContadoCentavos: 0,
      sinConteo: true,
      ...(autorizacion === undefined ? {} : { autorizacion }),
    },
    ambito: cajera,
    idempotencyKey: clave(),
  });
}

function reglaDe(resultado: Resultado<unknown>): unknown {
  return resultado.ok ? null : resultado.error.datos?.['regla'];
}

describe('DP-26 · una caja de un día anterior no cobra hasta su corte', () => {
  it(
    'cobrar con la caja de hace dos días se rechaza con el aviso; después del corte y con la caja de hoy, pasa',
    async () => {
      const vieja = await cajaDeHaceDias(2);
      const { ordenId } = await sentarYPedir(salon, 0, [{ platillo: 'arrachera', cantidad: '1' }]);

      const rechazo = await cobrarExacto(cajera, ordenId, Number(PRECIO_ARRACHERA));
      expect(rechazo.ok).toBe(false);
      expect(reglaDe(rechazo)).toBe('CAJA_PENDIENTE_DE_CORTE');
      expect(rechazo.ok ? '' : rechazo.error.mensaje).toMatch(
        /^La Caja 1 sigue abierta desde el [a-zé]+ \d{2}-\d{2}\. Haz su corte antes de cobrar\.$/,
      );
      // No se escribió nada: ni pago ni movimiento en la caja vieja.
      const pagos = await obtenerDb()
        .selectFrom('pagos')
        .select('id')
        .where('orden_id', '=', ordenId)
        .execute();
      expect(pagos).toHaveLength(0);

      // La pantalla lo sabe al entrar.
      const estado = exigirOk(
        await comando(estadoDeCaja, { entrada: {}, ambito: cajera, idempotencyKey: clave() }),
        'caja.estado',
      );
      expect(estado.pendienteDeCorte?.sesionCajaId).toBe(vieja);
      expect(estado.pendienteDeCorte?.enEstaTerminal).toBe(true);
      expect(estado.horaCambioDeDia).toBe('05:00');

      // El corte normal, CON conteo, sí se puede: con la mesa de hoy viva, no se traba (la cobra la
      // caja de hoy).
      const corte = exigirOk(
        await comando(cerrarCaja, {
          entrada: { efectivoContadoCentavos: 100_000 },
          ambito: cajera,
          idempotencyKey: clave(),
        }),
        'caja.cerrar',
      );
      expect(corte.aviso?.mensaje).toMatch(/las cobrará la caja de hoy/);
      const cerrada = await obtenerDb()
        .selectFrom('sesiones_caja')
        .select(['estado', 'diferencia_centavos'])
        .where('id', '=', vieja)
        .executeTakeFirstOrThrow();
      expect(cerrada).toEqual({ estado: 'cerrada', diferencia_centavos: 0n });

      // La caja de hoy cobra.
      await abrirCajaReal(cajera, 0);
      exigirOk(await cobrarExacto(cajera, ordenId, Number(PRECIO_ARRACHERA)), 'venta.cobrar');
      await soltar();
    },
    POR_COMANDOS,
  );

  it(
    'el corte SIN conteo pide el PIN de mando, de un solo uso, y deja la diferencia sin comparar',
    async () => {
      const vieja = await cajaDeHaceDias(1);

      expect(reglaDe(await cortarSinConteo())).toBe('PUESTO_NO_OTORGABLE');
      expect(reglaDe(await cortarSinConteo(firma('retiro')))).toBe('PUESTO_NO_OTORGABLE');

      const n = clave();
      exigirOk(await cortarSinConteo(firma('corte_sin_conteo', n)), 'corte sin conteo');
      const fila = await obtenerDb()
        .selectFrom('sesiones_caja')
        .select([
          'estado',
          'efectivo_contado_centavos',
          'efectivo_esperado_centavos',
          'diferencia_centavos',
          'notas_cierre',
        ])
        .where('id', '=', vieja)
        .executeTakeFirstOrThrow();
      expect(fila).toEqual({
        estado: 'cerrada',
        efectivo_contado_centavos: 0n,
        efectivo_esperado_centavos: 100_000n,
        diferencia_centavos: null,
        notas_cierre: 'Corte sin conteo de efectivo.',
      });
      const auditoria = await obtenerDb()
        .selectFrom('auditoria')
        .select('payload')
        .where('accion', '=', 'caja.cerrar')
        .where('entidad_id', '=', vieja)
        .executeTakeFirstOrThrow();
      expect(auditoria.payload).toMatchObject({
        sinConteo: true,
        autorizadoPor: gerenteId,
        autorizacion: n,
        contadoCentavos: null,
        diferenciaCentavos: null,
      });

      // La misma autorización no sirve dos veces.
      await cajaDeHaceDias(1);
      expect(reglaDe(await cortarSinConteo(firma('corte_sin_conteo', n)))).toBe(
        'AUTORIZACION_USADA',
      );
      await soltar();
    },
    POR_COMANDOS,
  );

  it(
    'con la caja de HOY no hay corte sin conteo ni candado, y la hora de cambio se configura',
    async () => {
      await abrirCajaReal(cajera, 0);
      expect(reglaDe(await cortarSinConteo(firma('corte_sin_conteo')))).toBe('TRANSICION_INVALIDA');
      const estado = exigirOk(
        await comando(estadoDeCaja, { entrada: {}, ambito: cajera, idempotencyKey: clave() }),
        'caja.estado',
      );
      expect(estado.pendienteDeCorte).toBeNull();

      const duenoId = await sembrarCompanero(salon.negocio, { nombre: 'Don Poncho', rol: 'dueno' });
      const dueno: Ambito = { ...cajera, rol: 'dueno', empleoId: duenoId };
      exigirOk(
        await comando(fijarAjustesDelCorte, {
          entrada: {
            mostrarCostosACaja: false,
            comisionTerminalBp: null,
            horaCambioDeDia: '06:30',
          },
          ambito: dueno,
          idempotencyKey: clave(),
        }),
        'caja.fijar_ajustes_del_corte',
      );
      const despues = exigirOk(
        await comando(estadoDeCaja, { entrada: {}, ambito: cajera, idempotencyKey: clave() }),
        'caja.estado',
      );
      expect(despues.horaCambioDeDia).toBe('06:30');
      // La cajera no la cambia.
      const deLaCajera = await comando(fijarAjustesDelCorte, {
        entrada: { mostrarCostosACaja: false, comisionTerminalBp: null, horaCambioDeDia: '00:00' },
        ambito: cajera,
        idempotencyKey: clave(),
      });
      expect(deLaCajera.ok).toBe(false);
      await soltar();
    },
    POR_COMANDOS,
  );
});

/** Deja el aparato sin caja para la siguiente prueba (cierra lo que esté abierto, contando 0). */
async function soltar(): Promise<void> {
  const abierta = await obtenerDb()
    .selectFrom('sesiones_caja')
    .select('id')
    .where('terminal_id', '=', cajera.terminalId ?? '')
    .where('estado', '=', 'abierta')
    .executeTakeFirst();
  if (abierta === undefined) return;
  await obtenerDb()
    .updateTable('sesiones_caja')
    .set({ abierta_en: new Date() })
    .where('id', '=', abierta.id)
    .execute();
  exigirOk(
    await comando(cerrarCaja, {
      entrada: { efectivoContadoCentavos: 0 },
      ambito: cajera,
      idempotencyKey: clave(),
    }),
    'soltar la caja',
  );
}
