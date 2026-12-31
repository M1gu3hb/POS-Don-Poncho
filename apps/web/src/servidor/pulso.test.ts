import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MAXIMO_DE_LECTURAS, RUTAS_DEL_PULSO } from '~/pulso/contrato';

/**
 * DP-35 · LA RUTA `/api/pulso` no decide nada: cada lectura la contesta SU ruta, con la cookie y las
 * cabeceras de quien pregunta. Aquí las rutas son de mentira y devuelven lo que les llegó.
 */

const { recibidas, contesta } = vi.hoisted(() => ({
  recibidas: [] as { ruta: string; cabeceras: Headers; cuerpo: string }[],
  contesta: { valor: (cuerpo: string): Response | Promise<Response> => new Response(cuerpo) },
}));

vi.mock('@morphiqpos/app/sesion', () => ({
  ultimaActividadDelNegocio: (organizacionId: string) => Promise.resolve(`de-${organizacionId}`),
}));
vi.mock('~/servidor/http', () => ({
  conSesion: async (_: Request, fn: (s: { organizacionId: string }) => Promise<unknown>) => {
    const salida = await fn({ organizacionId: 'org' });
    return salida instanceof Response ? salida : Response.json({ ok: true, datos: salida });
  },
}));
const ruta = vi.hoisted(() => () => ({
  POST: async (peticion: Request) => {
    const cuerpo = await peticion.text();
    recibidas.push({ ruta: new URL(peticion.url).pathname, cabeceras: peticion.headers, cuerpo });
    return contesta.valor(cuerpo);
  },
}));
vi.mock('../../app/api/datos/consultar/route', ruta);
vi.mock('../../app/api/caja/estado/route', ruta);
vi.mock('../../app/api/inventario/insumos-bajos/route', ruta);
vi.mock('../../app/api/restaurante/avisos-de-listo/route', ruta);
vi.mock('../../app/api/restaurante/carrito-de-la-mesa/route', ruta);
vi.mock('../../app/api/restaurante/para-llevar-del-dia/route', ruta);

const { POST } = await import('../../app/api/pulso/route');

const pedir = async (lecturas: unknown) => {
  const respuesta = await POST(
    new Request('https://pos.ejemplo/api/pulso', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': '9999',
        'x-morphiqpos-request': '1',
        cookie: 'sesion=abc',
        'idempotency-key': 'no-debe-pasar',
      },
      body: JSON.stringify({ lecturas }),
    }),
  );
  return {
    estado: respuesta.status,
    cuerpo: (await respuesta.json()) as {
      datos: { actividad: string; lecturas: { tipo: string; estado?: number; huella?: string }[] };
    },
  };
};
const CONSULTAR = '/api/datos/consultar';

beforeEach(() => {
  recibidas.length = 0;
  contesta.valor = (cuerpo) =>
    Response.json({ ok: true, datos: cuerpo, correlationId: crypto.randomUUID() });
});

describe('/api/pulso', () => {
  it('entrega cada lectura a su ruta con la cookie de quien pregunta y su cuerpo intacto', async () => {
    const { cuerpo } = await pedir(RUTAS_DEL_PULSO.map((r) => ({ ruta: r, cuerpo: '{"ñ":1}' })));
    expect(cuerpo.datos.actividad).toBe('de-org');
    expect(recibidas.map((r) => r.ruta).sort()).toEqual([...RUTAS_DEL_PULSO].sort());
    for (const r of recibidas) {
      expect(r.cuerpo).toBe('{"ñ":1}');
      expect(r.cabeceras.get('cookie')).toBe('sesion=abc');
      expect(r.cabeceras.get('x-morphiqpos-request')).toBe('1');
      expect(r.cabeceras.get('content-length')).toBe('8');
      expect(r.cabeceras.get('idempotency-key')).toBeNull();
    }
  });

  it('contesta «igual» si nada cambió, aunque el identificador de correlación sea otro', async () => {
    const lectura = { ruta: CONSULTAR, cuerpo: '{"a":1}' };
    const primera = await pedir([lectura]);
    const huella = primera.cuerpo.datos.lecturas[0]?.huella;
    expect((await pedir([{ ...lectura, huella }])).cuerpo.datos.lecturas).toEqual([
      { tipo: 'igual' },
    ]);
    contesta.valor = () => Response.json({ ok: true, datos: 'otra cosa' });
    expect((await pedir([{ ...lectura, huella }])).cuerpo.datos.lecturas[0]?.tipo).toBe('completa');
  });

  it('el error de una lectura llega con su estado y no toca a las demás', async () => {
    contesta.valor = (cuerpo) =>
      cuerpo === '{"mala":1}'
        ? Response.json({ ok: false }, { status: 403 })
        : Response.json({ ok: true });
    const { cuerpo } = await pedir([
      { ruta: CONSULTAR, cuerpo: '{"mala":1}' },
      { ruta: CONSULTAR, cuerpo: '{}' },
    ]);
    expect(cuerpo.datos.lecturas.map((l) => l.estado)).toEqual([403, 200]);
  });

  it('un 403 nunca se da por «igual», y lo que revienta o no cabe se pide aparte', async () => {
    contesta.valor = () => Response.json({ ok: false }, { status: 403 });
    const negada = (await pedir([{ ruta: CONSULTAR, cuerpo: '{}' }])).cuerpo.datos.lecturas[0];
    const otra = await pedir([{ ruta: CONSULTAR, cuerpo: '{}', huella: negada?.huella }]);
    expect(otra.cuerpo.datos.lecturas[0]?.tipo).toBe('completa');

    contesta.valor = () => Promise.reject(new Error('x'));
    expect((await pedir([{ ruta: CONSULTAR, cuerpo: '{}' }])).cuerpo.datos.lecturas).toEqual([
      { tipo: 'aparte' },
    ]);
    contesta.valor = (c) => new Response(c === '{"g":1}' ? 'x'.repeat(3_000_000) : '{}');
    const { cuerpo } = await pedir([
      { ruta: CONSULTAR, cuerpo: '{"g":1}' },
      { ruta: CONSULTAR, cuerpo: '{}' },
    ]);
    expect(cuerpo.datos.lecturas.map((l) => l.tipo)).toEqual(['aparte', 'completa']);
  });

  it('rechaza lo que no es una lista de lecturas permitidas', async () => {
    const buena = { ruta: CONSULTAR, cuerpo: '{}' };
    for (const mala of [
      undefined,
      [],
      'x',
      [null],
      [{ ruta: '/api/datos/escribir', cuerpo: '{}' }],
      [{ ruta: CONSULTAR, cuerpo: {} }],
      Array.from({ length: MAXIMO_DE_LECTURAS + 1 }, () => buena),
    ])
      expect((await pedir(mala)).estado).toBe(400);
    expect(recibidas).toHaveLength(0);
  });
});
