import { CONFIG_POR_OMISION, guardarConfiguracionParcial } from '@morphiqpos/app/puente';
import { describe, expect, it } from 'vitest';

import { TARJETAS } from './secciones.ts';

/**
 * DP-27 · LO QUE UNA TARJETA GUARDA POR EL CAMINO GENÉRICO, EL SERVIDOR LO DEJA GUARDAR.
 *
 * Una tarjeta de Configuración que guarda con `ConfiguracionNegocio.update` manda sus claves al
 * puente, que sólo acepta las de su lista (`CLAVES_EDITABLES`). Si una clave falta ahí, el
 * interruptor se pinta, se mueve… y al guardar el servidor dice «no es un campo editable». Ninguna
 * prueba lo veía: quitar `imprimir_corte_en_ticket` de esa lista pasaba todo en verde.
 *
 * Sin base de datos: la lista se revisa ANTES de tocar la transacción (por eso basta un `{}`); lo
 * que pase después —la base que no existe— no es asunto de esta prueba.
 */

const ORG = '11111111-1111-4111-8111-111111111111';
const GENERICO = 'puente: ConfiguracionNegocio.update';
type Transaccion = Parameters<typeof guardarConfiguracionParcial>[0];

async function motivoAlGuardar(clave: string): Promise<string> {
  const valor = (CONFIG_POR_OMISION as Readonly<Record<string, unknown>>)[clave] ?? null;
  try {
    await guardarConfiguracionParcial({} as Transaccion, ORG, { [clave]: valor });
    return '';
  } catch (fallo: unknown) {
    return fallo instanceof Error ? fallo.message : String(fallo);
  }
}

describe('el servidor deja guardar lo que guarda cada tarjeta genérica', () => {
  const claves = [
    ...new Set(TARJETAS.filter((t) => t.con === GENERICO).flatMap((t) => t.guarda)),
  ].sort();

  it('hay tarjetas genéricas, y entre ellas «El corte al cerrar» con sus dos interruptores', () => {
    expect(claves.length).toBeGreaterThan(10);
    expect(claves).toContain('descargar_pdf_corte_auto');
    expect(claves).toContain('imprimir_corte_en_ticket');
  });

  it('ninguna clave de esas tarjetas es «no editable» para el puente', async () => {
    const rechazadas: string[] = [];
    for (const clave of claves) {
      if ((await motivoAlGuardar(clave)).includes('no es un campo editable'))
        rechazadas.push(clave);
    }
    expect(rechazadas).toEqual([]);
  });

  it('y la prueba sí ve una clave que no está en la lista', async () => {
    expect(await motivoAlGuardar('clave_inventada')).toContain('no es un campo editable');
  });
});
