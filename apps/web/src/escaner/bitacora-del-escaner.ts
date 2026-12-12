/**
 * DP-32 · CÓMO ACABÓ CADA VEZ QUE SE ABRIÓ EL ESCÁNER, AL SERVIDOR (`escaner.registrar_sesion`).
 *
 * `BarcodeScanner.jsx` (heredado, sin tipos ni pruebas de componente) sólo llama a estas funciones:
 * la cuenta de qué pasó mientras estuvo abierto vive aquí, donde se prueba. Al cerrarse manda UN
 * renglón: con qué motor leyó, si leyó, si la cámara falló y por qué, cuántos códigos rechazó la
 * pantalla, si se pasó a lo manual y cuánto duró abierto.
 *
 * NUNCA manda lo que se leyó: el QR de una mesa es la llave de su portal.
 *
 * El aviso NO detiene nada: si no llega (sin internet) se escribe en la consola y la pantalla sigue.
 */
import { invocarComando } from '~/cliente/api';

export type PantallaConEscaner = 'mesero' | 'cobro';
export type MotorDelEscaner = 'nativo' | 'zxing' | 'ninguno';
export type FalloDelEscaner =
  'PERMISO_NEGADO' | 'SIN_CAMARA' | 'CAMARA_OCUPADA' | 'NO_SOPORTADO' | 'DESCONOCIDO';

export interface BitacoraDelEscaner {
  readonly id: string;
  readonly pantalla: PantallaConEscaner;
  readonly abiertaEn: number;
  motor: MotorDelEscaner;
  leidos: number;
  rechazados: number;
  manual: boolean;
  /** El primer fallo de la cámara en esta apertura; los siguientes suelen ser el mismo. */
  fallo: FalloDelEscaner | null;
  /** Ya se mandó: cerrar y desmontar a la vez no lo manda dos veces. */
  enviada: boolean;
}

export interface ReporteDelEscaner {
  readonly pantalla: PantallaConEscaner;
  readonly motor: MotorDelEscaner;
  readonly resultado: 'leyo' | 'fallo' | 'cancelado';
  readonly codigo: FalloDelEscaner | null;
  readonly leidos: number;
  readonly rechazados: number;
  readonly manual: boolean;
  readonly duracionMs: number;
}

/** Igual que en el servidor: más de un día abierto es una pestaña olvidada. */
const DURACION_MAXIMA_MS = 24 * 60 * 60 * 1000;
const LECTURAS_MAXIMAS = 10_000;

const PANTALLAS: readonly string[] = ['mesero', 'cobro'];

/** ¿Esta pantalla registra su escáner? El escáner sin `pantalla` (u otra) no manda nada. */
export function esPantallaConEscaner(valor: unknown): valor is PantallaConEscaner {
  return typeof valor === 'string' && PANTALLAS.includes(valor);
}

export function abrirBitacora(
  pantalla: PantallaConEscaner,
  ahora: number,
  id: string,
): BitacoraDelEscaner {
  return {
    id,
    pantalla,
    abiertaEn: ahora,
    motor: 'ninguno',
    leidos: 0,
    rechazados: 0,
    manual: false,
    fallo: null,
    enviada: false,
  };
}

/** El nombre del motor de `BarcodeScanner.jsx` (`native`, `zxing`, `none`) como lo guarda el servidor. */
export function motorDe(engine: unknown): MotorDelEscaner {
  if (engine === 'native') return 'nativo';
  if (engine === 'zxing') return 'zxing';
  return 'ninguno';
}

/**
 * Por qué no arrancó la cámara, a partir del error de `getUserMedia` o de zxing.
 *
 * `NotAllowedError` también es lo que da el navegador cuando la cabecera `Permissions-Policy` de la
 * ruta niega la cámara (DP-13.2): para quien lo lee es lo mismo, «no le dejaron usar la cámara».
 */
export function falloDeLaCamara(error: unknown): FalloDelEscaner {
  const nombre =
    typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';
  switch (nombre) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'PERMISO_NEGADO';
    case 'NotFoundError':
    case 'OverconstrainedError':
    case 'DevicesNotFoundError':
      return 'SIN_CAMARA';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'CAMARA_OCUPADA';
    case 'NotSupportedError':
    case 'TypeError':
      return 'NO_SOPORTADO';
    default:
      return 'DESCONOCIDO';
  }
}

export function anotarMotor(bitacora: BitacoraDelEscaner | null, engine: unknown): void {
  if (bitacora === null) return;
  bitacora.motor = motorDe(engine);
  // Sin cámara en el navegador no hay nada que arrancar: es un fallo, no una cancelación.
  if (bitacora.motor === 'ninguno') anotarFallo(bitacora, 'NO_SOPORTADO');
}

export function anotarFallo(bitacora: BitacoraDelEscaner | null, fallo: FalloDelEscaner): void {
  if (bitacora?.fallo !== null) return;
  bitacora.fallo = fallo;
}

/**
 * Lo que contestó la pantalla a un código. `false` explícito es «no es para mí» (el QR que no es de
 * una mesa); cualquier otra respuesta —incluido `undefined`, que es lo que contestan las pantallas
 * que no deciden— cuenta como aceptado.
 */
export function anotarLectura(bitacora: BitacoraDelEscaner | null, respuesta: unknown): void {
  if (bitacora === null) return;
  if (respuesta === false)
    bitacora.rechazados = Math.min(bitacora.rechazados + 1, LECTURAS_MAXIMAS);
  else bitacora.leidos = Math.min(bitacora.leidos + 1, LECTURAS_MAXIMAS);
}

export function anotarManual(bitacora: BitacoraDelEscaner | null): void {
  if (bitacora === null) return;
  bitacora.manual = true;
}

/** El renglón como lo acepta el servidor. El fallo manda sobre «leyó»: es lo que hay que arreglar. */
export function reporteDe(bitacora: BitacoraDelEscaner, ahora: number): ReporteDelEscaner {
  const duracion = Math.round(ahora - bitacora.abiertaEn);
  const resultado = bitacora.fallo !== null ? 'fallo' : bitacora.leidos > 0 ? 'leyo' : 'cancelado';
  return {
    pantalla: bitacora.pantalla,
    motor: bitacora.motor,
    resultado,
    codigo: bitacora.fallo,
    leidos: bitacora.leidos,
    rechazados: bitacora.rechazados,
    manual: bitacora.manual,
    duracionMs: Number.isFinite(duracion) ? Math.min(Math.max(duracion, 0), DURACION_MAXIMA_MS) : 0,
  };
}

/**
 * Cierra la bitácora y manda su renglón sin esperar. Devuelve el reporte (o `null` si no había nada
 * que mandar) para que la prueba lo vea. La clave es la de la apertura: un reintento del mismo
 * aviso no cuenta doble.
 */
export function cerrarBitacora(
  bitacora: BitacoraDelEscaner | null,
  ahora: number,
  enviar: (reporte: ReporteDelEscaner, clave: string) => void = enviarAlServidor,
): ReporteDelEscaner | null {
  if (bitacora === null || bitacora.enviada) return null;
  bitacora.enviada = true;
  const reporte = reporteDe(bitacora, ahora);
  enviar(reporte, `escaner:${bitacora.id}`);
  return reporte;
}

function enviarAlServidor(reporte: ReporteDelEscaner, clave: string): void {
  invocarComando<unknown>('/api/escaner/registrar-sesion', reporte, {
    idempotencyKey: clave.slice(-200),
  }).catch((error: unknown) => {
    // No es crítico: el mesero ya tiene su mesa (o ya la eligió a mano). Queda en la consola.
    console.error('[escaner] no se pudo registrar cómo acabó el escáner:', error);
  });
}
