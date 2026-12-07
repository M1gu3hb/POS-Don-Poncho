/**
 * DP-27 · EL CORTE AL CERRAR, montado como lo monta la pantalla de Caja: `CorteEnElRolloAlCerrar`
 * en la PÁGINA (el que sale solo) y `CorteEnElRollo` dentro del diálogo de «Caja cerrada» (el botón,
 * la vista previa y los avisos). Con un `QueryClient` propio y lo que la prueba conteste en
 * `/api/datos/consultar` (la configuración del negocio) y en `/api/caja/hoja-del-corte` (la hoja).
 * La app, si la hay, es la falsa de `pruebas/e2e/ayudantes/app-falsa.ts`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';

import { CorteEnElRollo } from '~/corte/ticket/CorteEnElRollo';
import { CorteEnElRolloAlCerrar } from '~/corte/ticket/CorteEnElRolloAlCerrar';
import { hojaDePrueba } from '~/corte/ticket/hoja-de-prueba';

let montado = null;

function pintar(sesionCajaId, conElDialogo) {
  montado.raiz.render(
    <QueryClientProvider client={montado.consultas}>
      <CorteEnElRolloAlCerrar key={sesionCajaId} sesionCajaId={sesionCajaId} />
      {conElDialogo ? (
        <section aria-label="Caja cerrada correctamente">
          <CorteEnElRollo sesionCajaId={sesionCajaId} />
        </section>
      ) : null}
    </QueryClientProvider>,
  );
}

/** Lo que Caja monta al cerrar. `conElDialogo: false` es el diálogo de «Caja cerrada» ya cerrado. */
export function montarElCierre({ sesionCajaId, conElDialogo = true }) {
  if (montado === null) {
    const lugar = document.createElement('div');
    lugar.id = 'el-cierre';
    document.body.appendChild(lugar);
    montado = {
      lugar,
      raiz: createRoot(lugar),
      // Como la app: el caché vive mientras la página viva.
      consultas: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    };
  }
  pintar(sesionCajaId, conElDialogo);
}

/**
 * DP-27 · Registros → Cortes: un «Imprimir en ticket» por cierre, como en `CorteRow` (la hoja se lee
 * al pulsar). Usa el mismo caché que el cierre.
 */
export function montarLosCortes(sesiones) {
  montarElCierre({ sesionCajaId: '', conElDialogo: false });
  montado.raiz.render(
    <QueryClientProvider client={montado.consultas}>
      <ul aria-label="Cortes">
        {sesiones.map((id) => (
          <li key={id}>
            <span>Corte {id}</span>
            <CorteEnElRollo sesionCajaId={id} texto="Imprimir en ticket" leerLaHoja="al-pulsar" />
          </li>
        ))}
      </ul>
    </QueryClientProvider>,
  );
}

/**
 * La hoja del domingo (la de las pruebas unitarias), para que el «servidor» de la prueba la conteste:
 * la prueba no la importa porque su `tsconfig` no resuelve los alias de la app.
 */
export function hojaDelDomingo() {
  return hojaDePrueba();
}

/** Quita todo lo que montó el cierre (como irse de la pantalla), sin olvidar el caché. */
export function desmontarElCierre() {
  if (montado === null) return;
  montado.raiz.render(null);
}
