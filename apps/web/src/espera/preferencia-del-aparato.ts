import { MINUTOS_MAXIMOS } from './reglas';

/**
 * EL MODO ESPERA DE ESTE APARATO (DP-11.2): encendido o apagado y sus minutos (o los de cada
 * pantalla). Vive en el aparato, como la vista «Solicitudes» (DP-D24): una tableta se queda como
 * caja o como cocina sin rol ni PIN nuevos. Si el navegador niega el almacén, lo de omisión.
 *
 * DP-28 · VIENE APAGADO. Las terminales de Don Poncho son viejas y la capa (la hora, el logo y
 * Morfi animado) las alentaba: Miguel pidió que no se duerma ninguna pantalla salvo que el
 * negocio lo encienda en Configuración → Este aparato. Lo guardado ANTES de este cambio (sin
 * `version`, o con otra) se ignora y cuenta como apagado: así se apaga ya en todos los aparatos,
 * aunque alguien lo hubiera tocado. Lo que se guarde desde ahora lleva `version` y se respeta.
 */
export const CLAVE_DE_LA_ESPERA = 'morphiqpos.modo-espera';

/** Sube cuando lo guardado antes deba dejar de contar (DP-28: 2). */
export const VERSION_DE_LA_ESPERA = 2;

export interface PreferenciaDeEspera {
  readonly activa: boolean;
  /** `null`: los de cada pantalla (3 en Caja y Tablero, 2 en Cocina). */
  readonly minutos: number | null;
}

export const ESPERA_DE_OMISION: PreferenciaDeEspera = { activa: false, minutos: null };

interface Lector {
  getItem(clave: string): string | null;
}
interface Escritor {
  setItem(clave: string, valor: string): void;
}

function minutosValidos(valor: unknown): number | null {
  return typeof valor === 'number' &&
    Number.isInteger(valor) &&
    valor >= 1 &&
    valor <= MINUTOS_MAXIMOS
    ? valor
    : null;
}

export function leerPreferenciaDeEspera(almacen: Lector | null): PreferenciaDeEspera {
  try {
    const texto = almacen?.getItem(CLAVE_DE_LA_ESPERA) ?? null;
    if (texto === null) return ESPERA_DE_OMISION;
    const leido: unknown = JSON.parse(texto);
    if (typeof leido !== 'object' || leido === null) return ESPERA_DE_OMISION;
    const { version, activa, minutos } = leido as {
      version?: unknown;
      activa?: unknown;
      minutos?: unknown;
    };
    // Lo de antes de DP-28 (encendido por omisión) no cuenta: apagado.
    if (version !== VERSION_DE_LA_ESPERA) return ESPERA_DE_OMISION;
    if (typeof activa !== 'boolean') return ESPERA_DE_OMISION;
    return { activa, minutos: minutosValidos(minutos) };
  } catch {
    // Ventana privada, datos bloqueados o un valor roto: lo de omisión, sin tumbar la pantalla.
    return ESPERA_DE_OMISION;
  }
}

/** Guarda la preferencia; `false` si el navegador no dejó (la pantalla lo dice). */
export function guardarPreferenciaDeEspera(
  almacen: Escritor | null,
  preferencia: PreferenciaDeEspera,
): boolean {
  if (almacen === null) return false;
  try {
    almacen.setItem(
      CLAVE_DE_LA_ESPERA,
      JSON.stringify({
        version: VERSION_DE_LA_ESPERA,
        activa: preferencia.activa,
        minutos: preferencia.minutos,
      }),
    );
    return true;
  } catch {
    return false;
  }
}
