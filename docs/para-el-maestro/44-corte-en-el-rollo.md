# 44 · El corte en la impresora de tickets, corto (DP-27)

**Sin migración.** Una clave nueva en `configuracion.valores` (`imprimir_corte_en_ticket`, falsa por omisión) y código; genérico
de cualquier negocio con impresora de tickets. Apagado, nada cambia: el corte sigue siendo el PDF de siempre.

## Qué hace

El dueño enciende, en Configuración → Caja → **«El corte al cerrar»**, el interruptor «Imprimir el corte en la impresora de
tickets». Desde el siguiente cierre:

- Dentro de la app y en un aparato que imprime el corte (`perfil.imprime.corte`), al cerrar la caja sale **solo y una vez** un
  corte corto en el rollo, al ancho del ticket (`ancho_papel_ticket`: 58 u 80 mm), con las copias del corte
  (`copias_de_impresion.corte`) y su pie «COPIA 1 DE 2».
- En cualquier otro caso (navegador, o un aparato que no imprime el corte), el diálogo «Caja cerrada» trae el botón
  **«Imprimir corte en ticket»**: enseña el papel tal como sale y ahí se imprime. Nunca se abre ningún diálogo solo.
- En **Registros → Cortes**, cada cierre del día ya cerrado trae **«Imprimir en ticket»** junto a «Ver PDF» (la hoja se lee al
  pulsar, no al pintar la lista).
- Si la hoja del corte no se puede leer, **no sale papel**: se dice, con «Reintentar». La caja se cierra igual; el cierre nunca
  espera al papel.

## Qué sale en el papel (DP-D235)

De la MISMA hoja del servidor que el PDF (`caja.hoja_del_corte`), con las cuentas de `apps/web/src/corte/hoja.ts`: encabezado,
ventas, por mesero, propinas por mesero, productos (el más vendido primero, sin importes), dinero, efectivo en caja con la
**DIFERENCIA** y su sentido («+$684.00 (sobra)»; sin conteo, «Sin conteo», nunca «$0.00»), utilidad sólo con `verCostos`, por
surtir (cinco nombres y «y N más») y TOTAL. El inventario gastado nunca sale. Cada renglón en UNA línea, recortado con «…»; la
hora siempre de la Ciudad de México.

## Los archivos (llevar al maestro)

- **El papel** — `apps/web/src/corte/ticket/`: `corte-en-ticket.ts` (modelo puro) con `renglones-del-papel.ts`,
  `productos-del-papel.ts` y `utilidad-del-papel.ts`; `CorteEnTicket.tsx` (el papel térmico de DP-20, `data-documento="corte"`).
  En `corte/hoja.ts` se exportan `MOVIMIENTO` y `margenDelCorte` y se agrega `diaYHora`.
- **Cómo sale** — `salida-del-rollo.ts` (cuándo sale solo, sin React), `use-corte-en-el-rollo.ts` (el interruptor y la hoja,
  leídos del servidor al cerrar), `CorteEnElRolloAlCerrar.tsx` (invisible, en la PÁGINA: un diálogo de Radix desmonta lo que
  tiene adentro), `CorteEnElRollo.tsx` (el botón: `al-montar` al cerrar, `al-pulsar` en Registros) y `VistaPreviaDelRollo.tsx`.
- **La impresión** — `printDocument({ objetivo })` en `heredado/lib/print.js` (el nodo a imprimir; sin él, lo de siempre) y
  `pieDeLaCopia(numero, total, documento)` en `impresion/termico/estilo.ts` (el corte numera las copias).
- **Dónde se monta** — `heredado/pages/Caja.jsx` (la página y el diálogo «Caja cerrada»), `src/restaurante/CierreDiario.tsx`
  (junto al PDF) y `heredado/pages/Registros.jsx` (`CorteRow`, sólo `cierre_diario` cerrado).
- **La clave** — `packages/app/src/puente/configuracion.ts` (omisión y `CLAVES_EDITABLES`), `heredado/lib/ConfigContext.jsx`,
  `src/configuracion/ajustes-de-tarjetas.ts` y `secciones.ts` (la tarjeta «El corte al cerrar», antes «PDF del corte al cerrar»).

## Las pruebas

`corte-en-ticket.test.ts` y `corte-en-ticket-dinero.test.ts` (una por regla), `pie-de-la-copia.test.ts`,
`salida-del-rollo.test.ts`, `corte-al-cerrar.contrato.test.ts`, `corte-en-registros.contrato.test.ts` y el contrato general
`configuracion/el-servidor-guarda-cada-tarjeta.contrato.test.ts` (cada clave de una tarjeta genérica la acepta el puente). Con la
impresora falsa (`pnpm test:impresion`): `corte-en-el-rollo.spec.ts` (ESC/POS punto por punto en 58 y 80 mm, 50 ventas y 30
productos = 41.8 cm), `corte-al-cerrar.spec.ts` y `corte-en-registros.spec.ts` (con la app falsa). Todas validadas mutando el
código real.

## Qué es genérico y qué es de Don Poncho

Todo es genérico. Lo único de Don Poncho son los datos de prueba (`hoja-de-prueba.ts`: «LA TRADICIONAL BARBACOA DE DON PONCHO»,
la barbacoa por kilo), que en el maestro se cambian por los suyos. Decisiones: DP-D234 a DP-D239.
