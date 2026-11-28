# DP-26 · La caja que no se cerró el domingo, y el candado de «corte pendiente»

> Sábado 28-11-2026, con el restaurante vendiendo. Decisiones DP-D231 a DP-D233.

## Parte A · La separación (hecha y verificada en producción, 11:4x de la CDMX)

**Qué había (lectura de producción, antes de tocar nada).** La sesión `be4ca3f6…` (Caja 1, serie CC, «Aparato 32», abierta por
«Dueño» el 22-11 a las 10:07, fondo $1,000) seguía abierta: 47 cuentas del 22-11 (46 pagadas por $40,100.25, A-1037 a A-1083, y
A-1082 reembolsada por $1,400.50), 47 pagos, 27 movimientos y 1 devolución; y de hoy, 2 cuentas (A-1084 efectivo $631.50, A-1085
tarjeta $1,411.50), 2 pagos y 1 movimiento. Ninguna otra tabla tenía filas de esa caja (las 18 que apuntan a `sesiones_caja`,
sacadas de `pg_constraint`, más `merma_barra_turno`). Nada ambiguo: ninguna cuenta, pago, movimiento ni devolución cruzaba de día.

**Qué se hizo.** `scripts/separar-caja-olvidada.mjs` (DP-D231): lo de antes del 28-11 00:00 (CDMX) se movió a una sesión NUEVA ya
cerrada; la abierta se quedó como la caja de hoy. Una sola transacción, con el candado del cierre, verificación dentro y auditoría.
Antes: respaldo JSON de todas las filas de la caja; ensayo en una copia local fiel (39 tablas, 3,999 filas, mismo md5 que
producción), revisada en la app; ensayo en producción (revirtió); en serio; verificación de sólo lectura.

| Antes y después (las dos sesiones juntas)                     | Antes        | Después      |
| ------------------------------------------------------------- | ------------ | ------------ |
| Cuentas / terminadas                                          | 49 / 49      | 49 / 49      |
| Pagos / su suma                                               | 49 / $43,543.75 | 49 / $43,543.75 |
| Ventas (pagos confirmados)                                    | $43,543.75   | $43,543.75   |
| Propinas                                                      | $695.43      | $695.43      |
| Pagado en efectivo                                            | $23,408.00   | $23,408.00   |
| Movimientos / efectivo del cajón                              | 28 / $24,408.00 | 28 / $24,408.00 |
| Devoluciones / devuelto                                       | 1 / $1,400.50 | 1 / $1,400.50 |
| Todo el negocio: pagos, propinas, movimientos, devoluciones   | 86 · $68,351.00 · $1,208.51 · 59 · 1 | iguales |

**El corte CC-103 del domingo 22-11** (sesión `9df1ee98…`): 47 cuentas, ventas $41,500.75 ($40,100.25 neto del reembolso), propinas
$695.43, 27 movimientos, efectivo esperado **$23,776.50** (fondo $1,000 + $22,776.50 cobrados en efectivo), de 10:07 a 22:31 del
22-11. **Sin conteo**: contado 0 (la base lo exige en una caja cerrada), diferencia vacía, sin quién cerró; nota «Corte hecho por
soporte el 28-11: la caja no se cerró el 22-11. Sin conteo de efectivo.». Sale en Registros (22-11, «Cortes (1)») y en el historial
de la Caja como DPC-0103.

**La caja de hoy** (sigue abierta, `be4ca3f6…`): 2 cuentas, $2,043.00, efectivo esperado **$631.50**, abierta desde las 09:27
(un minuto antes de lo primero de hoy), fondo $0, nota «Separada por soporte el 28-11 de la caja del 22-11». Su alta se igualó a
su apertura (`--alinear-alta`) para que su corte de esta noche no salga también en el 22-11 de Registros.

**El canal.** Este contenedor no alcanza el 5432 de producción: el texto que escribe el guion (`--emitir-sql`) se corrió TAL CUAL por
el canal SQL del proyecto, y el bloque comprueba su propia huella contra `current_query()` (una letra distinta y no toca nada).
Correlaciones en `auditoria`: separación `d7f5f29f-5016-4676-ade7-4c3b5d1db319`, alta `046b5591-1863-409e-8361-a4b414264f9e`.
El respaldo JSON quedó en el contenedor de la sesión (efímero); el durable es la auditoría (cada id movido y su `updated_at`).

**Lo que tiene que hacer Ale.**
1. Recargar la Caja.
2. Si hoy puso fondo en el cajón, registrarlo como **«Depósito»** (con el monto real) para que el corte de la noche cuadre: la caja
   de hoy quedó con fondo $0 porque el fondo de $1,000 se fue con la apertura del domingo.
3. En la noche, el corte normal.

## Parte B · El candado de «corte pendiente» (DP-D232)

- **Día de trabajo** desde las 05:00 de la CDMX, configurable en Configuración → Caja → «Corte de la caja».
- **Servidor:** `venta.cobrar` (todo cobro de una venta) y `credito.registrar_pago` en efectivo rechazan con `CAJA_PENDIENTE_DE_CORTE`
  («La Caja 1 sigue abierta desde el domingo 22-11. Haz su corte antes de cobrar.»). No se bloquean el corte, los retiros, gastos,
  depósitos ni devoluciones.
- **Pantalla:** aviso grande en la Caja (heredada y nueva) al entrar y al intentar cobrar, con «Hacer el corte pendiente» (el corte
  normal, con conteo; si la caja está en otro aparato, primero se trae) y «Corte sin conteo» con el PIN de gerente, administrador o
  dueño, de un solo uso; al terminar, «Abrir la caja de hoy». También en el Tablero de dueño, administrador y gerente.
- **El corte de una caja de otro día no espera a las mesas vivas** (las cobrará la caja de hoy): con la regla de siempre nadie habría
  podido cobrar.
- **Las hojas del corte dicen «Sin conteo»**, y el PDF de Registros ya muestra el esperado guardado de un corte sin conteo.
- **Pruebas:** unitarias del día de trabajo (04:59/05:00, medianoche, varios días, cruce de mes y año); integración contra Postgres
  (rechazo sin escribir nada, corte con mesa viva, PIN de un solo uso, diferencia nula, configuración), con mutación; Playwright con
  dedo a 1024×768 (`corte-pendiente.spec.ts`). Suite unitaria completa: 6,539 en verde; integración completa (base nueva migrada
  desde cero hasta la 204): 1,268 en verde. Puertas locales de `pnpm verify` en verde, y las e2e de caja, cobro, corte y
  configuración (10 de 11; la otra, abajo).
- **Revisión independiente** del diff: ningún camino de cobro se salta el candado y el corte sin conteo no se puede usar con la caja
  de hoy, sin PIN o con el PIN repetido. De ahí salió un arreglo: una zona horaria que `Intl` no entiende ya no rompe el cobro ni el
  corte (cae en la del negocio). Quedan, con su mensaje claro, dos frenos del corte de toda la sucursal: notas de mostrador por
  cobrar y pedidos cobrados sin entregar en la fila de barra.
- **Ojo para otros negocios:** quien abre caja antes de las 05:00 debe mover la «Hora en que cambia el día»; si no, a las 05:00 su
  caja queda como de ayer. Don Poncho (abre ~09:00, cierra ~01:30) no se ve afectado.
- **Falla anterior, no de DP-26:** `tactil-corte.spec.ts` («las dos cajas miden lo mismo») falla igual en `main` limpio (110.8 px):
  en 1280 de ancho los dos campos van uno debajo del otro.

## El PR y el despliegue

- **PR #64** (`M1gu3hb/POS-Don-Poncho`), CI 10 de 10 en verde (formato, lint, tipos, pruebas y build; contratos y mutaciones;
  permisos y aislamiento; jornadas completas de caja y de restaurante; adopción; dependencias), sin conflictos. Merge `b9a524f`.
  En el CI se corrigió una cosa: la etiqueta `PANTALLA · restaurante · cobro` se había ido a la línea 61 (`verify:cobertura`).
- **Desplegado el 28-11-2026 a las 13:30:52 de la CDMX** (`dpl_CAb1PKDjHU7BHBHYMjnsecvU69Qr`, READY). Miguel avisado antes.
  Reversa disponible: `dpl_9wSqydM7ccaVjMEGJSoyMdC5YFSi` (DP-25).
- **Después del despliegue (sólo lectura):** cero errores de ejecución en Vercel; un cobro nuevo entró a la caja de hoy a las 13:35;
  la caja de hoy cuenta como de hoy (sin pendiente) y el candado no rechazó nada. Ale no había registrado aún el «Depósito» del fondo.

## Parte C · H1 (DP-D233)

**No se activó.** `operacion-real.mjs` guarda la hora del servidor (no puede dejar «28-11 00:00»), exige un dueño activo que sea
usuario de plataforma («Miguel · Morphiq» está inactivo y la lista de plataforma está vacía: hacerlo correr pedía cambiar
configuración) y necesita el 5432. Queda para que Miguel decida.
