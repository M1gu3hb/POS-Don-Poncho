# DP-27 · El corte en la impresora de tickets (80 o 58 mm), corto

> Domingo 6-12-2026. Decisiones DP-D234 en adelante. Si te compactas o te retoman: lee esto primero.

## Estado

- **Paso actual:** Commit 1 listo para commit (puertas en verde); sigue el Commit 2 (la clave y el corte al cerrar).
- **Commits locales sin subir:** ninguno.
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
