# 43 · La caja pendiente de corte, el corte sin conteo y la caja olvidada (DP-26)

**Sin migración.** Todo vive en código y en `configuracion.valores`; genérico de cualquier negocio con cajas.

## Qué pasó

Una caja se abrió un domingo, nadie hizo su corte, y seis días después se seguía cobrando en ella: las ventas del día se sumaban al
corte de hace una semana y el esperado del cajón no tenía nada que ver con el dinero. Dos piezas: el **candado** (que no vuelva a
pasar) y el **guion** (cómo se arregla una caja así sin borrar ni crear ventas).

## El candado (llevar al maestro)

- **Día de trabajo** — `packages/domain/src/tiempo/dia-de-trabajo.ts` (puro, con su prueba): `diaDeTrabajo(instante, {horaCambio, zona})`,
  `cajaPendienteDeCorte`, `diaEnPalabras` («domingo 22-11»), `avisoDeCajaPendiente`. El día empieza a la `hora_cambio_de_dia`
  (05:00 por omisión) en `organizaciones.zona_horaria`.
- **Servidor** — `packages/app/src/caja/corte-pendiente.ts`: `leerReglaDelDia`, `pendienteDeCorte`, `exigirCajaDelDia` (lanza
  `CAJA_PENDIENTE_DE_CORTE`, código nuevo en `contracts/errores`) y `avalarElCorteSinConteo`. Lo exigen `venta.cobrar` y
  `credito.registrar_pago` (efectivo), después de cargar la caja y antes de inventario y folio. No lo exigen corte, corte de turno,
  retiros, gastos, depósitos ni devoluciones.
- **`caja.estado`** devuelve `pendienteDeCorte` (`sesionCajaId`, `nombreDeLaCaja`, `dia`, `abiertaEn`, `aviso`, `enEstaTerminal`,
  `puedoTraerla`) y `horaCambioDeDia`.
- **`caja.cerrar`**: `sinConteo: true` + `autorizacion` (`para: 'corte_sin_conteo'`, de un solo uso, `caja.cerrar` en
  `COMANDOS_QUE_GASTAN_AUTORIZACION`), sólo con la caja pendiente; deja contado 0 y diferencia NULL. Y el corte de una caja de otro
  día **no espera a las cuentas vivas** ni olvida los carritos del portal (`avisoDeCuentasParaLaCajaDeHoy`).
- **«Sin conteo»** es el invariante «cerrada + esperado guardado + diferencia nula» (`sinConteo` en `apps/web/src/corte/hoja.ts`,
  `corteSinConteo` en `corte-heredado/diferencia-del-corte.ts`): las hojas lo dicen con palabras.
- **Configuración** — `hora_cambio_de_dia` por `caja.fijar_ajustes_del_corte` (`horaCambioDeDia`, opcional, `HH:MM`), en
  `SOLO_POR_COMANDO` y `CLAVES_EDITABLES` del puente, con su validación y su valor por omisión.
- **Pantalla** — `apps/web/src/caja/AvisoDeCortePendiente.tsx` + `corte-pendiente.ts`: aviso grande, «Hacer el corte pendiente»
  (corte normal con conteo; si la caja está en otro aparato y se puede, primero `caja.traer`), «Corte sin conteo» con
  `PinDeSupervisor`, y «Abrir la caja de hoy» al terminar. En la Caja heredada, la Caja nueva, su cobro y el Tablero
  (`tablero/AvisoDeCajaSinCortar.tsx`).
- **Pruebas** — `dia-de-trabajo.test.ts`, `caja/corte-pendiente.integracion.test.ts`, `pruebas/e2e/corte-pendiente.spec.ts` (dedo,
  1024×768) y su ayudante `ayudantes/caja-de-ayer.ts` (mueve `abierta_en` en la base desechable: el servidor decide con su reloj).

## El guion de la caja olvidada (llevar al maestro como herramienta de soporte)

`scripts/separar-caja-olvidada.mjs` + `scripts/lib/separar-caja.mjs`: reparte una sesión en dos por el corte entre días, una
transacción con el candado del cierre, folio de `tomarFolio`, arqueo de `arqueoDeSesion`, verificación dentro de la transacción,
auditoría con cada id movido, respaldo previo y verificación de sólo lectura; ensayo por omisión; se detiene ante cualquier
ambigüedad. `--emitir-sql` deja el texto para un canal SQL cuando no hay 5432, con **huella** sobre `current_query()` para que
sólo corra el texto exacto del guion. `--alinear-alta` iguala el `created_at` de la caja de hoy a su apertura.
