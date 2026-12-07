# DP-27 · El corte en la impresora de tickets (80 o 58 mm), corto

> Domingo 6-12-2026. Decisiones DP-D234 en adelante. Si te compactas o te retoman: lee esto primero.

## Estado

- **Paso actual:** Commit 4 (cierre) listo; sigue subir los cuatro a `main`, correr el CI a mano (`verificar.yml`) y mirar el despliegue de Vercel.
- **Commits locales sin subir:** ninguno a `main`. Los Commits 1 (`c6a1620`), 2 (`e3a4175`) y 3 (`bb36f49`) están en la rama de trabajo `origin/ccr-953278ef-tul6jo`; el 4, local hasta subirlo junto con los demás.
- **Agentes corriendo:** ninguno.
- **Ojo en este contenedor:** `pnpm typecheck` truena en turbo («Exec format error»); se corre `pnpm -r run typecheck` y los tres `tsc -p` de la raíz. `verify:aspecto` necesita `git fetch --unshallow origin main` (base `cf12dcd`). La impresora falsa: `MORPHIQPOS_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome pnpm test:impresion`.
- **Base:** `main` = `origin/main` = `b9a524f` (DP-26), limpio. Rama de trabajo local `ccr-953278ef-tul6jo` (idéntica a `main`).

## El encargo llegó cortado

El mensaje se cortó a media descripción del Commit 1 («…rompe a propósito una reg»). Los commits 2 a 4 se
decidieron con D1–D10 y la Parte 4 (DP-D234):

1. **1/4 · El corte en el rollo: el papel corto y cómo sale.** Modelo puro, componente térmico, el pie
   «COPIA N DE M» del corte, `printDocument({ objetivo })`, `MOVIMIENTO` exportado, pruebas unitarias y la
   prueba de la impresora falsa (ESC/POS punto por punto, 58 y 80 mm, la medida de 55 cm y el tope).
2. **2/4 · La clave y el corte al cerrar.** `imprimir_corte_en_ticket` (falsa por omisión), la tarjeta «El
   corte al cerrar» con sus dos interruptores, y la conexión: diálogo «Caja cerrada» de `/caja` y «Cierre del
   día» (`/restaurante/cierre-diario-y-arqueo`, que SÍ está en el menú de Don Poncho).
3. **3/4 · Reimprimir desde Registros → Cortes** (D6).
4. **4/4 · Cierre:** lo que falte de pruebas, DECISIONES y este archivo.

## Bitácora

- Repo leído: `REGLAS.md`, `CONTEXTO.md`, `apps/web/AGENTS.md`, final de `DECISIONES.md` (DP-D233),
  `PROGRESO-DP26.md`. No hay `AGENTS.md`/`CLAUDE.md` en la raíz.
- `morphiq-uso.json` no existe en este contenedor (Linux): se trabaja normal.
- Commit 1: modelo `corte-en-ticket.ts` (+ `renglones-del-papel.ts`, `productos-del-papel.ts`, `utilidad-del-papel.ts`),
  `CorteEnTicket.tsx`, `hoja-de-prueba.ts`; `pieDeLaCopia` por documento; `printDocument({ objetivo })`. 27 pruebas del modelo
  (dos archivos, para quedar bajo 300 líneas) + 3 del pie;
  14 de la impresora falsa (`corte-en-el-rollo.spec.ts`). Papel mirado en 58 y 80 mm: se corrigió «Ventas en efectivo (4)» que
  perdía la cuenta en 58 mm y la columna de pago. 50 ventas + 30 productos a 80 mm = 41.8 cm; 300 ventas = 127.7 cm.
- Mutaciones (Commit 1): 23 destructivas fallan, 3 inocuas pasan; la del signo de la diferencia de apertura PASABA y se cerró
  con un caso positivo. DP-D234 a DP-D236 escritas. `verificar-adopcion.mjs` declara los 3 estados del papel y
  `folio.contrato.test.ts` sus folios (ya vestidos por el servidor).
- Puertas del Commit 1: format, lint, typecheck (por paquete), verify:heredado/aspecto/adopcion/estilos/estructura/residuos/
  pruebas, `pnpm test:unit` (722 archivos, 7,700 pruebas) y `pnpm test:impresion` (52) en verde.
- Commit 2: clave `imprimir_corte_en_ticket` (puente, `ConfigContext.jsx`, `CLAVES_EDITABLES`), tarjeta «El corte al cerrar»
  con su segundo interruptor; `salida-del-rollo.ts` (cuándo sale solo, sin React), `use-corte-en-el-rollo.ts` (las consultas),
  `CorteEnElRolloAlCerrar.tsx` (en la página, sale solo una vez) y `CorteEnElRollo.tsx` (botón, vista previa, avisos) montados en
  Caja y en el cierre diario. Pruebas: `salida-del-rollo.test.ts` (8), `corte-al-cerrar.contrato.test.ts` (4) y
  `pruebas/impresion/corte-al-cerrar.spec.ts` (6, con la app falsa). DP-D237 escrita. Las e2e que buscaban «PDF del corte al
  cerrar» ya buscan «El corte al cerrar».
- Mutaciones (Commit 2, `vitest` + la impresora falsa en cada una): 17 de 18 destructivas fallaban; la que PASABA era quitar la
  clave de `CLAVES_EDITABLES` (el servidor rechazaría guardar el interruptor y nadie lo vería): se cerró con
  `el-servidor-guarda-cada-tarjeta.contrato.test.ts` (ahora falla; reordenar la lista pasa). 4 inocuas pasan. `verify:adopcion`
  declara los estados de las dos piezas nuevas. La spec del cierre le pide la hoja al arnés (`pruebas/tsconfig.json` no resuelve
  `~/`). El mapa de QA no se regeneró (ya estaba atrasado en `main`); sí `efectos.json`.
- Commit 2 hecho: `e3a4175` (puertas en verde: format, lint, typecheck por paquete y los tres de la raíz, verify:heredado/
  aspecto/adopcion/estilos/estructura/residuos/pruebas, `test:unit` 725 archivos y 7,715 pruebas, `test:impresion` 58). Al correr
  la suite completa saltaron dos contratos generales: los folios de los títulos (declarados) y la llave de la hoja, que ahora es
  una función con raíz propia `corte-en-el-rollo` (nadie la invalida al cerrar).
- Commit 3: `CorteEnElRollo` con modos `al-montar` / `al-pulsar`; `VistaPreviaDelRollo.tsx` (la vista previa, con espera y fallo);
  `CorteRow` de Registros monta «Imprimir en ticket» en cierres cerrados. Pruebas: `corte-en-registros.spec.ts` (3, app falsa) y
  `corte-en-registros.contrato.test.ts` (3). DP-D238.
- Mutaciones (Commit 3): 10 de 11 destructivas fallaban; la que PASABA era «al cerrar, el botón sin esperar la hoja»: se cerró
  con «servidor lento» en `corte-al-cerrar.spec.ts` (la hoja retenida; el esqueleto se afirma presente, no visible: sin el CSS
  de la app mide 0 px). 3 inocuas pasan. El aviso de fallo y el folio del título se mudaron a `VistaPreviaDelRollo.tsx`: sus
  excepciones en `folio.contrato` y `verificar-adopcion` se mudaron con ellos. Papel mirado otra vez a 58 y 80 mm.
- Puertas del Commit 3 en verde: format, lint, typecheck por paquete y los tres de la raíz, verify:heredado/aspecto/adopcion/
  estilos/estructura/residuos/pruebas/primitivas/enlaces/lecturas/escrituras/tipos-de-pantalla/rastro/pendientes, `test:unit`
  (726 archivos, 7,718 pruebas) y `test:impresion` (62). Lint pidió no dejar una función vacía en «servidor lento».
- Commit 3 hecho: `bb36f49`, subido a la rama de trabajo.
- Commit 4 (cierre): `docs/para-el-maestro/44-corte-en-el-rollo.md` con su renglón en el índice, y DP-D239 (en producción
  nada cambia hasta encenderlo; cómo se enciende; los huecos: la impresora física, la app real con sesión, el CSS en el arnés y
  el mapa de QA sin regenerar). Antes de subir a `main`, `pnpm build` de la web en local.

## Para encenderlo (Miguel)

1. Configuración → Caja → «El corte al cerrar» → «Imprimir el corte en la impresora de tickets».
2. En el aparato de la caja (con la app), Configuración → Laboratorio del proveedor → «6 · Qué imprime este aparato» → «Corte»,
   para que salga solo al cerrar. Si no, sale con el botón «Imprimir corte en ticket» del diálogo «Caja cerrada».
3. El primer cierre, mirar el papel. Para reimprimir: Registros → Cortes → «Imprimir en ticket».
