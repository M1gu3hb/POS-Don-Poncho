/**
 * «APRENDE EL POS» · los videos para el dueño y el gerente. Puro.
 *
 * Diez videos cortos (1 a 2 ½ min) grabados con las pantallas reales del POS en un demo local, sin
 * datos del negocio. Viven en `public/aprende-videos/` (H.264 comprimido, ~4 MB cada uno): se
 * sirven como archivo estático, no entran al bundle y el navegador sólo los baja al darles play.
 */
export interface VideoDeAprende {
  readonly numero: number;
  readonly titulo: string;
  readonly porque: string;
  /** El nombre del archivo, sin extensión: `<archivo>.mp4` y `<archivo>.jpg` (portada). */
  readonly archivo: string;
  readonly segundos: number;
  readonly tema: TemaDeAprende;
}

export type TemaDeAprende = 'caja' | 'mesas' | 'negocio';

export const NOMBRE_DEL_TEMA: Readonly<Record<TemaDeAprende, string>> = {
  caja: 'Caja y corte',
  mesas: 'Mesas y cuentas',
  negocio: 'El negocio',
};

export const CARPETA_DE_VIDEOS = '/aprende-videos';

export const VIDEOS_DE_APRENDE: readonly VideoDeAprende[] = [
  {
    numero: 1,
    titulo: 'Cierra la caja el mismo día',
    porque: 'Si la caja se queda abierta, el corte mezcla dos días y nunca cuadra.',
    archivo: '1-cerrar-la-caja-el-mismo-dia',
    segundos: 116,
    tema: 'caja',
  },
  {
    numero: 2,
    titulo: 'Anota el efectivo que entra y sale',
    porque:
      'Si sacas dinero del cajón o metes cambio sin anotarlo, el corte no cuadra. Anótalo y el POS lo cuenta solo.',
    archivo: '2-efectivo-que-entra-y-sale',
    segundos: 99,
    tema: 'caja',
  },
  {
    numero: 3,
    titulo: 'Entrega las propinas con tarjeta',
    porque:
      'La propina que pagan con tarjeta llega al banco del negocio. Tú se la das en efectivo al mesero, y queda registrado.',
    archivo: '3-entregar-propinas-con-tarjeta',
    segundos: 95,
    tema: 'caja',
  },
  {
    numero: 4,
    titulo: 'Abre la mesa a nombre del mesero',
    porque:
      'Si tú abres la mesa, elige al mesero que la atiende. Así su propina le llega a él, aunque cobres tú.',
    archivo: '4-abrir-mesa-a-nombre-del-mesero',
    segundos: 91,
    tema: 'mesas',
  },
  {
    numero: 5,
    titulo: 'Quita un platillo o devuelve dinero',
    porque:
      'Antes de cobrar se quita el platillo con un motivo; después de cobrar se hace una devolución con tu PIN. Todo queda registrado.',
    archivo: '5-quitar-platillos-y-devolver',
    segundos: 125,
    tema: 'mesas',
  },
  {
    numero: 6,
    titulo: 'Mira cómo va el negocio',
    porque:
      'Con lo que registra el POS sabes cuánto vendiste, qué se vende más y cómo va contra la semana pasada.',
    archivo: '6-ver-como-va-el-negocio',
    segundos: 93,
    tema: 'negocio',
  },
  {
    numero: 7,
    titulo: 'Si la caja quedó abierta de ayer',
    porque:
      'Si una noche no se cerró la caja, al otro día no deja cobrar hasta hacer ese corte. Así cada día cuadra por separado.',
    archivo: '7-si-la-caja-quedo-abierta-de-ayer',
    segundos: 139,
    tema: 'caja',
  },
  {
    numero: 8,
    titulo: 'Registra tus compras y gastos',
    porque:
      'Cada peso que sale del negocio se anota: así el corte cuadra y sabes cuánto ganas de verdad.',
    archivo: '8-compras-y-gastos',
    segundos: 133,
    tema: 'negocio',
  },
  {
    numero: 9,
    titulo: 'Si el ticket no sale',
    porque:
      'La venta ya quedó guardada: no se vuelve a cobrar. Se reimprime desde Ventas y en Registros ves por qué falló.',
    archivo: '9-si-el-ticket-no-sale',
    segundos: 72,
    tema: 'mesas',
  },
  {
    numero: 10,
    titulo: 'Cambios del día a día',
    porque:
      'Agotar un platillo, cambiar un precio o dar de alta a un mesero: lo haces tú, sin esperar a nadie.',
    archivo: '10-cambios-del-dia-a-dia',
    segundos: 132,
    tema: 'negocio',
  },
];

/** «1:56». */
export function duracionDicha(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
}

export function rutaDelVideo(video: VideoDeAprende): string {
  return `${CARPETA_DE_VIDEOS}/${video.archivo}.mp4`;
}

export function rutaDeLaPortada(video: VideoDeAprende): string {
  return `${CARPETA_DE_VIDEOS}/${video.archivo}.jpg`;
}

/** Los vistos se guardan en ESTE aparato: es una ayuda para no perderse, no un registro. */
export const CLAVE_DE_VISTOS = 'morphiqpos.aprende.vistos';

export function leerVistos(crudo: string | null): ReadonlySet<number> {
  if (crudo === null) return new Set();
  try {
    const valor: unknown = JSON.parse(crudo);
    if (!Array.isArray(valor)) return new Set();
    return new Set(valor.filter((n): n is number => Number.isInteger(n)));
  } catch {
    return new Set();
  }
}
