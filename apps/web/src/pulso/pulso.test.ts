import { QueryClient, QueryObserver, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { consultarPuente, invocarComando } from '~/cliente/api';

import { api } from '../../heredado/api/cliente';

import type { LecturaPedida } from './contrato';
import { crearPulso, enVivo, seguirElPulso } from './pulso';
import { EN_VIVO } from './ritmo';

/**
 * DP-35 · El pulso entero —reloj, lote y React Query de verdad— contra un servidor de mentira que
 * se porta como `/api/pulso`: huella por texto, «igual» si no cambió.
 */

// `unidad` corre con la condición `react-server`, donde el paquete de React no carga. El motor de las
// consultas es el mismo y no usa React: se toma de la dependencia del propio `react-query`.
vi.mock('@tanstack/react-query', async () => {
  const { createRequire } = await import('node:module');
  const deReactQuery = createRequire(
    createRequire(import.meta.url).resolve('@tanstack/react-query'),
  );
  return deReactQuery('@tanstack/query-core') as object;
});

const MINUTO = 60_000;

/** Lo único que el pulso toca del navegador: eventos y si la ventana se ve. */
const ventana = vi.hoisted(() => {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  Object.assign(globalThis, { window, document });
  return { window, document };
});

let actividad: string | null;
let ventas: readonly unknown[];
let modo: 'bien' | 'sin-red' | 'rota' | 'sin-sesion' | 'colgada';
let llamadas: { ruta: string; lecturas?: LecturaPedida[] }[];

const delPulso = () => llamadas.filter((l) => l.ruta === '/api/pulso');
const directas = () => llamadas.filter((l) => l.ruta !== '/api/pulso');
const textoDe = (cuerpo: string) =>
  JSON.stringify({ ok: true, datos: cuerpo.includes('Venta') ? ventas : [] });

function servidor(ruta: string, init: RequestInit): Promise<Response> {
  const cuerpo = init.body as string;
  const lecturas =
    ruta === '/api/pulso'
      ? (JSON.parse(cuerpo) as { lecturas: LecturaPedida[] }).lecturas
      : undefined;
  llamadas.push(lecturas === undefined ? { ruta } : { ruta, lecturas });
  if (modo === 'sin-red') return Promise.reject(new TypeError('Failed to fetch'));
  if (lecturas === undefined) return Promise.resolve(new Response(textoDe(cuerpo)));
  if (modo === 'rota') return Promise.resolve(new Response('<html>', { status: 500 }));
  if (modo === 'sin-sesion')
    return Promise.resolve(
      Response.json(
        { ok: false, error: { codigo: 'NO_AUTENTICADO', mensaje: 'x' } },
        { status: 401 },
      ),
    );
  if (modo === 'colgada')
    return new Promise((_, rechazar) => {
      init.signal?.addEventListener('abort', () => {
        rechazar(new DOMException('', 'AbortError'));
      });
    });
  return Promise.resolve(
    Response.json({
      ok: true,
      datos: {
        actividad,
        lecturas: lecturas.map((l) => {
          const texto = textoDe(l.cuerpo);
          return l.huella === texto
            ? { tipo: 'igual' }
            : { tipo: 'completa', estado: 200, cuerpo: texto, huella: texto };
        }),
      },
    }),
  );
}

let cliente: QueryClient;
let pulso: ReturnType<typeof crearPulso>;
const soltarObservadores: (() => void)[] = [];

function mirar(
  llave: string,
  queryFn: (c: { signal: AbortSignal }) => Promise<unknown>,
  cada: number,
  opciones: { enSegundoPlano?: boolean } = {},
) {
  const observador = new QueryObserver(cliente, {
    queryKey: [llave],
    queryFn,
    meta: enVivo(cada, opciones),
  });
  soltarObservadores.push(observador.subscribe(() => undefined));
  return observador;
}
const caja = () =>
  mirar(
    'caja',
    () => api.entidades.Venta.filter({ estado: 'cuenta_solicitada' }),
    EN_VIVO.alMomento,
  );
const esconder = (si: boolean) => {
  ventana.document.visibilityState = si ? 'hidden' : 'visible';
  ventana.document.dispatchEvent(new Event('visibilitychange'));
};
const pasar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(servidor));
  actividad = '2027-01-02T10:00:00.000Z';
  ventas = [{ id: 'a' }];
  modo = 'bien';
  llamadas = [];
  cliente = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
  pulso = crearPulso(cliente);
  pulso.arrancar();
});
afterEach(() => {
  for (const dejar of soltarObservadores.splice(0)) dejar();
  pulso.parar();
  cliente.clear();
  esconder(false);
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('el pulso del aparato (DP-35)', () => {
  it('junta las lecturas de los tres caminos en una llamada y cada quien recibe lo suyo', async () => {
    const a = caja();
    const b = mirar('mesas', () => consultarPuente('Mesa'), EN_VIVO.alMomento);
    const c = mirar(
      'avisos',
      ({ signal }) => invocarComando('/api/restaurante/avisos-de-listo', {}, { signal }),
      EN_VIVO.alMomento,
    );
    await pasar(100);
    expect(directas()).toHaveLength(3);
    llamadas = [];
    await pasar(3_100);
    expect(directas()).toHaveLength(0);
    expect(delPulso()).toHaveLength(1);
    expect(delPulso()[0]?.lecturas).toHaveLength(3);
    expect(a.getCurrentResult().data).toEqual([{ id: 'a' }]);
    expect(b.getCurrentResult().data).toEqual([]);
    expect(c.getCurrentResult().data).toEqual([]);
  });

  it('lo que cambia se ve en el siguiente latido, y lo igual sigue contando como lectura', async () => {
    const a = caja();
    await pasar(7_000);
    const antes = a.getCurrentResult().dataUpdatedAt;
    await pasar(3_100);
    expect(a.getCurrentResult().dataUpdatedAt).toBeGreaterThan(antes);
    ventas = [{ id: 'a' }, { id: 'b' }];
    await pasar(3_100);
    expect(a.getCurrentResult().data).toHaveLength(2);
  });

  it('una caja olvidada baja a 180 llamadas por hora; antes una sola de sus lecturas hacía 1,800', async () => {
    caja();
    await pasar(9 * MINUTO);
    llamadas = [];
    await pasar(MINUTO);
    expect(llamadas.length).toBeGreaterThanOrEqual(19);
    await pasar(65 * MINUTO);
    llamadas = [];
    await pasar(60 * MINUTO);
    expect(llamadas.length).toBeGreaterThanOrEqual(170);
    expect(llamadas.length).toBeLessThanOrEqual(181);
  });

  it('dormida, un pedido nuevo se ve en 20 s y la regresa a su paso', async () => {
    const a = caja();
    await pasar(120 * MINUTO);
    ventas = [{ id: 'a' }, { id: 'nueva' }];
    await pasar(20_100);
    expect(a.getCurrentResult().data).toHaveLength(2);
    llamadas = [];
    await pasar(30_000);
    expect(llamadas.length).toBeGreaterThanOrEqual(9);
  });

  it('dormida, la actividad del negocio la despierta aunque sus lecturas no cambien', async () => {
    caja();
    await pasar(120 * MINUTO);
    actividad = '2027-01-02T12:00:00.000Z';
    await pasar(20_100);
    llamadas = [];
    await pasar(30_000);
    expect(llamadas.length).toBeGreaterThanOrEqual(9);
  });

  it('dormida, un toque la pone al día en el momento; una tecla atorada no', async () => {
    caja();
    await pasar(120 * MINUTO);
    await pasar(5_000);
    llamadas = [];
    ventana.window.dispatchEvent(Object.assign(new Event('keydown'), { key: '5', repeat: true }));
    await pasar(10);
    expect(llamadas).toHaveLength(0);
    ventana.window.dispatchEvent(new Event('pointerdown'));
    await pasar(10);
    expect(llamadas).toHaveLength(1);
  });

  it('si no se sabe la actividad, no descansa', async () => {
    actividad = null;
    caja();
    await pasar(120 * MINUTO);
    llamadas = [];
    await pasar(MINUTO);
    expect(llamadas.length).toBeGreaterThanOrEqual(19);
  });

  it('escondida sólo sigue lo que avisa desde el fondo, y al volver se pone al día', async () => {
    caja();
    mirar(
      'llevar',
      () => invocarComando('/api/restaurante/para-llevar-del-dia', {}),
      EN_VIVO.alMomento,
      { enSegundoPlano: true },
    );
    await pasar(3_500);
    esconder(true);
    llamadas = [];
    await pasar(MINUTO + 5_000);
    expect(llamadas.length).toBeGreaterThanOrEqual(5);
    expect(llamadas.length).toBeLessThanOrEqual(7);
    for (const l of llamadas) expect(l.lecturas).toHaveLength(1);
    llamadas = [];
    esconder(false);
    await pasar(10);
    expect(delPulso()[0]?.lecturas).toHaveLength(2);
  });

  it('si el pulso se rompe, las lecturas salen solas a su ruta y nadie ve un error', async () => {
    const a = caja();
    await pasar(100);
    modo = 'rota';
    ventas = [{ id: 'a' }, { id: 'b' }];
    await pasar(3_100);
    expect(a.getCurrentResult().isError).toBe(false);
    expect(a.getCurrentResult().data).toHaveLength(2);
    llamadas = [];
    await pasar(20_000);
    expect(delPulso()).toHaveLength(0);
    expect(directas().length).toBeGreaterThanOrEqual(6);
    modo = 'bien';
    llamadas = [];
    await pasar(20_000);
    expect(delPulso().length).toBeGreaterThan(0);
  });

  it('sin red conserva lo que había, insiste más despacio y se recupera sola', async () => {
    const a = caja();
    await pasar(4_000);
    modo = 'sin-red';
    llamadas = [];
    await pasar(MINUTO);
    expect(a.getCurrentResult().data).toHaveLength(1);
    expect(delPulso().length).toBeLessThanOrEqual(9);
    modo = 'bien';
    ventas = [{ id: 'a' }, { id: 'b' }];
    await pasar(10_000);
    expect(a.getCurrentResult().data).toHaveLength(2);
    expect(a.getCurrentResult().isError).toBe(false);
  });

  it('con la sesión cerrada cada lectura recibe su 401, como siempre', async () => {
    const a = caja();
    await pasar(100);
    modo = 'sin-sesion';
    vi.mocked(fetch).mockImplementation((ruta, init) =>
      ruta === '/api/pulso'
        ? servidor(ruta, init!)
        : Promise.resolve(
            Response.json(
              { ok: false, error: { codigo: 'NO_AUTENTICADO', mensaje: 'x' } },
              { status: 401 },
            ),
          ),
    );
    await pasar(6_000);
    expect(a.getCurrentResult().error).toMatchObject({ codigo: 'NO_AUTENTICADO', estado: 401 });
  });

  it('si el pulso se cuelga, a los 10 s las lecturas salen solas, también las del cobro', async () => {
    const a = caja();
    let leidas = 0;
    const dejar = seguirElPulso(async () => {
      await api.entidades.Mesa.list();
      leidas += 1;
    }, EN_VIVO.alMomento);
    await pasar(100);
    modo = 'colgada';
    ventas = [];
    await pasar(13_500);
    expect(a.getCurrentResult().data).toEqual([]);
    expect(leidas).toBe(1);
    await pasar(20_000);
    expect(leidas).toBeGreaterThanOrEqual(6);
    dejar();
  });

  it('con el pulso roto toda la tarde nadie se duerme: no hay cómo saber si se trabaja', async () => {
    const a = caja();
    modo = 'rota';
    await pasar(120 * MINUTO);
    ventas = [{ id: 'a' }, { id: 'b' }];
    await pasar(3_500);
    expect(a.getCurrentResult().data).toHaveLength(2);
  });

  it('una pantalla recién abierta no espera el reloj de la anterior', async () => {
    mirar('menu', () => api.entidades.Mesa.list(), EN_VIVO.deVezEnCuando);
    await pasar(5_000);
    const a = caja();
    await pasar(100);
    ventas = [];
    await pasar(4_600);
    expect(a.getCurrentResult().data).toEqual([]);
  });

  it('una lectura que falla no atrasa a las demás', async () => {
    caja();
    mirar('mala', () => Promise.reject(new Error('x')), EN_VIVO.alMomento);
    await pasar(3_100);
    llamadas = [];
    await pasar(30_000);
    expect(delPulso().length).toBeGreaterThanOrEqual(9);
  });

  it('una lectura cancelada no arrastra a las demás', async () => {
    const a = caja();
    const b = mirar(
      'avisos',
      ({ signal }) => invocarComando('/api/restaurante/avisos-de-listo', {}, { signal }),
      EN_VIVO.alMomento,
    );
    await pasar(3_000);
    void cliente.cancelQueries({ queryKey: ['avisos'] });
    ventas = [];
    await pasar(6_200);
    expect(a.getCurrentResult().data).toEqual([]);
    expect(b.getCurrentResult().isError).toBe(false);
  });

  it('quien relee sin React Query viaja en el mismo latido, y al soltarse deja de leer', async () => {
    caja();
    let leidas = 0;
    const dejar = seguirElPulso(async () => {
      await api.entidades.Mesa.list();
      leidas += 1;
    }, EN_VIVO.alMomento);
    await pasar(3_100);
    expect(leidas).toBe(1);
    expect(delPulso()).toHaveLength(1);
    expect(delPulso()[0]?.lecturas).toHaveLength(2);
    dejar();
    await pasar(10_000);
    expect(leidas).toBe(1);
  });

  it('una pantalla cerrada deja de leerse', async () => {
    caja();
    await pasar(4_000);
    for (const dejar of soltarObservadores.splice(0)) dejar();
    llamadas = [];
    await pasar(30_000);
    expect(llamadas).toHaveLength(0);
  });
});
