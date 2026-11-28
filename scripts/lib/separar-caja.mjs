/**
 * DP-26 · SEPARAR UNA CAJA QUE NO SE CERRÓ: el SQL, en un solo lugar.
 *
 * Una caja se abrió un día, nadie hizo su corte, y al día siguiente se siguió cobrando en ella.
 * Esto reparte esa sesión en dos, SIN BORRAR NI CREAR ninguna venta:
 *
 *   · la sesión abierta SE QUEDA como la caja de hoy (no se le cae a la cajera, y no choca con
 *     `sesiones_caja_un_lugar_abierto` de la 193 ni con «una abierta por terminal»);
 *   · lo de ANTES del corte entre días sale a una sesión NUEVA, ya cerrada, con el siguiente folio
 *     de corte y su efectivo esperado, SIN conteo (nadie contó ese día).
 *
 * Todo es UN bloque `do` —una transacción—, y el MISMO texto corre por las dos vías:
 *   · `pg` por la conexión de sesión (5432), desde `separar-caja-olvidada.mjs`;
 *   · o, donde esta máquina no alcanza el 5432, pegado TAL CUAL en el canal SQL del proyecto
 *     (`--emitir-sql`). No hay una segunda versión que mantener ni que se desvíe.
 *
 * El candado es el del cierre (`bloquearLasCajasDeLaSucursal` + `sesionAbiertaDeTerminal(…, true)`):
 * las cajas abiertas de la sucursal por id, `FOR UPDATE`, y luego la propia. El cobro inserta sus
 * pagos y movimientos con llave foránea a la sesión (`FOR KEY SHARE`), así que un cobro que llegue
 * en ese momento ESPERA a que esto termine y después cae en la caja de hoy; uno que ya iba a medias
 * termina antes de que esto mida nada.
 *
 * El folio del corte se toma con las MISMAS dos sentencias de `tomarFolio`
 * (`packages/data/src/repos/folios.ts`), y el efectivo esperado es el MISMO arqueo de
 * `arqueoDeSesion` (`packages/data/src/repos/caja.ts`): la suma de `movimientos_caja` de la sesión,
 * apertura incluida. Si una de esas dos cambia, este archivo tiene que cambiar con ella (lo cuida
 * `separar-caja.test.ts`).
 *
 * «Sin conteo»: `caja_cerrada_completa` exige `efectivo_contado_centavos` en una caja cerrada, así
 * que se deja en 0 —no se inventa un conteo igual al esperado, que diría «cuadró»—, con la
 * diferencia en NULL («no se comparó»), sin denominaciones, sin retiro, sin quién cerró, y la nota
 * de cierre lo dice con palabras.
 *
 * Si algo es AMBIGUO (una cuenta de un día con un pago, un movimiento o una devolución de otro; una
 * división partida entre días; una tabla con filas de la caja que este guion no sabe repartir), el
 * bloque aborta sin mover nada y dice qué fue. Es la única razón para detenerse.
 */
import { createHash, randomUUID } from 'node:crypto';

export const ACCION_DE_SEPARAR = 'soporte.separar_caja_olvidada';
export const ZONA_DEL_NEGOCIO = 'America/Mexico_City';
/** El prefijo del error con el que termina un ensayo: la transacción revierte siempre. */
export const MARCA_DE_ENSAYO = 'ENSAYO_SIN_CAMBIOS';
/**
 * Donde termina el texto del guion. Lo que venga después no cuenta para la huella: el canal SQL del
 * proyecto le agrega al final su propio comentario (`-- source: …`, `-- user: …`, `-- date: …`).
 */
export const FIN_DEL_TEXTO = '-- FIN-DP26';
const MARCA_DE_HUELLA = '__HUELLA_DEL_TEXTO__';

/**
 * La huella del texto: md5 de lo que hay antes de `FIN_DEL_TEXTO`, sin espacios y sin la huella
 * misma. El bloque la recalcula sobre `current_query()` —lo que de verdad llegó a Postgres— y si no
 * es la misma no toca nada: lo que corre en producción es, letra por letra, lo que escribió este
 * guion, y no una copia tecleada a mano.
 */
export function huellaDelTexto(texto) {
  const cuerpo = texto.split(FIN_DEL_TEXTO)[0];
  return createHash('md5')
    .update(cuerpo.replaceAll(MARCA_DE_HUELLA, '').replace(/\s+/g, ''))
    .digest('hex');
}

/** Las cuatro tablas que este guion sabe repartir por fecha. Cualquier otra, con filas, aborta. */
export const TABLAS_QUE_SE_REPARTEN = ['ordenes', 'pagos', 'movimientos_caja', 'devoluciones'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Un uuid validado, como literal. Lo que no tenga forma de uuid no llega al SQL. */
export function uuidLiteral(valor, nombre) {
  if (typeof valor !== 'string' || !UUID.test(valor)) {
    throw new Error(`${nombre}: «${String(valor)}» no es un uuid.`);
  }
  return `'${valor}'::uuid`;
}

/** Texto como literal estándar (`standard_conforming_strings` está en `on` desde la 9.1). */
export function textoLiteral(valor) {
  return `'${String(valor).replaceAll("'", "''")}'`;
}

/** `AAAA-MM-DD` validado: el día cuyo 00:00 (hora del negocio) es el corte entre días. */
export function diaLiteral(valor) {
  const m = typeof valor === 'string' ? DIA.exec(valor) : null;
  if (m === null) throw new Error(`--corte: «${String(valor)}» no es un día AAAA-MM-DD.`);
  const fecha = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (fecha.toISOString().slice(0, 10) !== valor) throw new Error(`--corte: «${valor}» no existe.`);
  return `'${valor}'`;
}

/**
 * Los totales que tienen que dar igual antes y después, sobre las filas que cumplen `donde`
 * (una condición sobre el alias `x`). Las cuentas cuentan todas; su IMPORTE, sólo las terminadas
 * (cerradas, cobradas o canceladas): una cuenta viva de hoy puede crecer mientras esto corre, y eso
 * no es dinero que se haya movido. (En el restaurante `cobrada_en` va nulo: cobrar la CIERRA.)
 */
export function totalesSql(donde) {
  return `jsonb_build_object(
      'cuentas',            (select count(*) from ordenes x where x.organizacion_id = v_org and ${donde}),
      'cuentas_terminadas', (select count(*) from ordenes x where x.organizacion_id = v_org and ${donde} and coalesce(x.cobrada_en, x.cerrada_en, x.cancelada_en) is not null),
      'importe_terminadas', (select coalesce(sum(x.total_centavos), 0) from ordenes x where x.organizacion_id = v_org and ${donde} and coalesce(x.cobrada_en, x.cerrada_en, x.cancelada_en) is not null),
      'pagos',              (select count(*) from pagos x where x.organizacion_id = v_org and ${donde}),
      'pagos_monto',        (select coalesce(sum(x.monto_centavos), 0) from pagos x where x.organizacion_id = v_org and ${donde}),
      'ventas',             (select coalesce(sum(x.monto_centavos), 0) from pagos x where x.organizacion_id = v_org and ${donde} and x.estado = 'confirmado'),
      'propinas',           (select coalesce(sum(x.propina_centavos), 0) from pagos x where x.organizacion_id = v_org and ${donde}),
      'pagos_en_efectivo',  (select coalesce(sum(x.monto_centavos), 0) from pagos x where x.organizacion_id = v_org and ${donde} and x.metodo = 'efectivo'),
      'movimientos',        (select count(*) from movimientos_caja x where x.organizacion_id = v_org and ${donde}),
      'efectivo',           (select coalesce(sum(x.monto_centavos), 0) from movimientos_caja x where x.organizacion_id = v_org and ${donde}),
      'devoluciones',       (select count(*) from devoluciones x where x.organizacion_id = v_org and ${donde}),
      'devuelto',           (select coalesce(sum(x.monto_centavos), 0) from devoluciones x where x.organizacion_id = v_org and ${donde})
    )`;
}

/**
 * Lo de TODO el negocio que no puede moverse mientras la caja está bloqueada: pagos, movimientos y
 * devoluciones necesitan una sesión, y la única abierta es ésta. (Las cuentas no: una mesa se abre
 * sin caja, y contarla aquí haría fallar el guion por una mesa nueva.)
 */
export function totalesDelNegocioSql() {
  return `jsonb_build_object(
      'pagos',        (select count(*) from pagos x where x.organizacion_id = v_org),
      'pagos_monto',  (select coalesce(sum(x.monto_centavos), 0) from pagos x where x.organizacion_id = v_org),
      'propinas',     (select coalesce(sum(x.propina_centavos), 0) from pagos x where x.organizacion_id = v_org),
      'movimientos',  (select count(*) from movimientos_caja x where x.organizacion_id = v_org),
      'efectivo',     (select coalesce(sum(x.monto_centavos), 0) from movimientos_caja x where x.organizacion_id = v_org),
      'devoluciones', (select count(*) from devoluciones x where x.organizacion_id = v_org),
      'devuelto',     (select coalesce(sum(x.monto_centavos), 0) from devoluciones x where x.organizacion_id = v_org)
    )`;
}

/**
 * La transacción completa. `ensayo` (por omisión) la hace entera y termina con un error que lleva
 * el reporte: Postgres revierte todo, siempre. Sin ensayo, termina, y la sentencia de después
 * devuelve el reporte guardado en la auditoría.
 *
 * @param {{ organizacionId: string, sesionId: string, dia: string, persona: string,
 *           ensayo?: boolean, correlacion?: string }} datos
 * @returns {{ sql: string, correlacion: string }}
 */
export function sqlDeLaSeparacion(datos) {
  const correlacion = datos.correlacion ?? randomUUID();
  const ensayo = datos.ensayo !== false;
  const org = uuidLiteral(datos.organizacionId, '--org');
  const sesion = uuidLiteral(datos.sesionId, '--sesion');
  const corr = uuidLiteral(correlacion, 'correlación');
  const dia = diaLiteral(datos.dia);
  if (typeof datos.persona !== 'string' || datos.persona.trim() === '') {
    throw new Error('--persona: falta quién lo hace.');
  }
  const persona = textoLiteral(datos.persona);
  const manejadas = TABLAS_QUE_SE_REPARTEN.map((t) => `'public.${t}'::regclass`).join(', ');

  const sql = `-- DP-26 · separar-caja-olvidada · ${ensayo ? 'ENSAYO (revierte)' : 'EN SERIO'} · correlación ${correlacion}
do $separar$
declare
  v_org         constant uuid        := ${org};
  v_sesion      constant uuid        := ${sesion};
  v_corte       constant timestamptz := (${dia}::date::timestamp at time zone '${ZONA_DEL_NEGOCIO}');
  v_ensayo      constant boolean     := ${ensayo ? 'true' : 'false'};
  v_correlacion constant uuid        := ${corr};
  v_persona     constant text        := ${persona};
  v_huella      constant text        := '${MARCA_DE_HUELLA}';
  v_identidad   uuid;
  s             sesiones_caja%rowtype;
  v_nueva       uuid := gen_random_uuid();
  v_folio       bigint;
  v_cerrada_en  timestamptz;
  v_primero_hoy timestamptz;
  v_abierta_hoy timestamptz;
  v_esperado    bigint;
  v_esperado_hoy bigint;
  v_ordenes     uuid[];
  v_pagos       uuid[];
  v_movs        uuid[];
  v_devs        uuid[];
  v_movidas     jsonb;
  v_antes       jsonb;
  v_despues     jsonb;
  v_domingo     jsonb;
  v_hoy         jsonb;
  v_neg_antes   jsonb;
  v_neg_despues jsonb;
  v_reporte     jsonb;
  v_ambiguo     text;
  v_n           bigint;
  r             record;
  v_hoy_local   constant text := to_char(now() at time zone '${ZONA_DEL_NEGOCIO}', 'DD-MM');
  v_dia_local   text;
  v_nota_cierre text;
  v_nota_apertura text;
begin
  -- El texto que llegó es, letra por letra, el que escribió el guion (sin contar espacios).
  if md5(regexp_replace(replace(split_part(current_query(), '-- FIN' || '-DP26', 1), v_huella, ''),
                        '\\s+', '', 'g')) <> v_huella then
    raise exception 'SEPARAR: este texto no es exactamente el que escribió el guion (huella %). No se tocó nada.', v_huella;
  end if;

  -- Ni un cobro se queda esperando para siempre detrás de esto.
  perform set_config('lock_timeout', '15s', true);

  -- 0 · Quién: un dueño del negocio, por su nombre (como los demás guiones de producción).
  select i.id into v_identidad
    from empleos e
    join personas p on p.id = e.persona_id
    join identidades i on i.persona_id = p.id
   where e.organizacion_id = v_org and e.rol = 'dueno' and p.nombre = v_persona
   order by e.activo desc
   limit 1;
  if v_identidad is null then
    raise exception 'SEPARAR: «%» no es dueño de este negocio.', v_persona;
  end if;

  -- 1 · EL CANDADO, en el orden del cierre: las cajas abiertas de la sucursal por id, y la propia.
  perform 1
     from sesiones_caja c
    where c.organizacion_id = v_org
      and c.estado = 'abierta'
      and c.sucursal_id = (select x.sucursal_id from sesiones_caja x
                            where x.id = v_sesion and x.organizacion_id = v_org)
    order by c.id
      for update;
  select * into s from sesiones_caja where id = v_sesion and organizacion_id = v_org for update;
  if not found then
    raise exception 'SEPARAR: la sesión % no es de este negocio.', v_sesion;
  end if;
  if s.estado <> 'abierta' then
    raise exception 'SEPARAR: la sesión % ya está cerrada (folio %): ya se hizo su corte. No se toca.', v_sesion, s.folio;
  end if;
  if s.abierta_en >= v_corte then
    raise exception 'SEPARAR: la sesión abrió el %, después del corte entre días (%): no hay nada que separar.', s.abierta_en, v_corte;
  end if;
  v_dia_local := to_char(s.abierta_en at time zone '${ZONA_DEL_NEGOCIO}', 'DD-MM');

  -- 2 · Nada que este guion no sepa repartir: toda otra tabla que apunte a la sesión, vacía.
  for r in
    select distinct c.conrelid::regclass as tabla, a.attname::text as columna
      from pg_constraint c
      join pg_attribute a
        on a.attrelid = c.conrelid
       and a.attnum = c.conkey[array_position(c.confkey,
             (select k.attnum from pg_attribute k
               where k.attrelid = 'public.sesiones_caja'::regclass and k.attname = 'id'))]
     where c.contype = 'f'
       and c.confrelid = 'public.sesiones_caja'::regclass
       and not (a.attname = 'sesion_caja_id' and c.conrelid in (${manejadas}))
  loop
    execute format('select count(*) from %s where %I = $1', r.tabla, r.columna) into v_n using v_sesion;
    if v_n > 0 then
      raise exception 'SEPARAR · AMBIGUO: %.% tiene % fila(s) de esta caja y este guion no sabe repartirlas. No se movió nada.', r.tabla, r.columna, v_n;
    end if;
  end loop;
  -- (sin llave foránea, pero es de la caja)
  select count(*) into v_n from merma_barra_turno where sesion_caja_id = v_sesion;
  if v_n > 0 then
    raise exception 'SEPARAR · AMBIGUO: merma_barra_turno tiene % fila(s) de esta caja. No se movió nada.', v_n;
  end if;

  -- 3 · AMBIGÜEDAD: algo de un día con algo de otro. No se mueve nada; se avisa.
  select string_agg(o.serie || '-' || o.folio, ', ' order by o.folio) into v_ambiguo
    from ordenes o
   where o.organizacion_id = v_org and o.sesion_caja_id = v_sesion
     and (   (o.cobrada_en   is not null and (o.cobrada_en   < v_corte) <> (o.created_at < v_corte))
          or (o.cerrada_en   is not null and (o.cerrada_en   < v_corte) <> (o.created_at < v_corte))
          or (o.cancelada_en is not null and (o.cancelada_en < v_corte) <> (o.created_at < v_corte)));
  if v_ambiguo is not null then
    raise exception 'SEPARAR · AMBIGUO: cuenta(s) abierta(s) un día y cobrada(s) o cerrada(s) otro: %. No se movió nada.', v_ambiguo;
  end if;
  -- Una cuenta de antes del corte que sigue VIVA (ni cobrada ni cancelada) se cobraría hoy.
  select string_agg(o.serie || '-' || o.folio, ', ' order by o.folio) into v_ambiguo
    from ordenes o
   where o.organizacion_id = v_org and o.sesion_caja_id = v_sesion
     and o.created_at < v_corte
     and o.cobrada_en is null and o.cerrada_en is null and o.cancelada_en is null;
  if v_ambiguo is not null then
    raise exception 'SEPARAR · AMBIGUO: cuenta(s) de antes del corte que siguen sin cobrar ni cancelar: %. No se movió nada.', v_ambiguo;
  end if;

  select string_agg(distinct coalesce(o.serie || '-' || o.folio, p.id::text), ', ') into v_ambiguo
    from pagos p
    left join ordenes o on o.id = p.orden_id
   where p.organizacion_id = v_org and p.sesion_caja_id = v_sesion
     and (o.id is null
          or o.sesion_caja_id is distinct from v_sesion
          or (p.created_at < v_corte) <> (o.created_at < v_corte));
  if v_ambiguo is not null then
    raise exception 'SEPARAR · AMBIGUO: pago(s) de un día sobre una cuenta de otro (o de otra caja): %. No se movió nada.', v_ambiguo;
  end if;

  select string_agg(m.tipo || ' ' || m.id::text, ', ') into v_ambiguo
    from movimientos_caja m
   where m.organizacion_id = v_org and m.sesion_caja_id = v_sesion
     and (   (m.referencia_tipo is not null and m.referencia_tipo not in ('manual', 'orden', 'pago', 'devolucion'))
          or (m.referencia_tipo = 'orden' and not exists (
                select 1 from ordenes o where o.id = m.referencia_id and o.sesion_caja_id = v_sesion
                   and (o.created_at < v_corte) = (m.created_at < v_corte)))
          or (m.referencia_tipo = 'pago' and not exists (
                select 1 from pagos p where p.id = m.referencia_id and p.sesion_caja_id = v_sesion
                   and (p.created_at < v_corte) = (m.created_at < v_corte)))
          or (m.referencia_tipo = 'devolucion' and not exists (
                select 1 from devoluciones d where d.id = m.referencia_id and d.sesion_caja_id = v_sesion
                   and (d.created_at < v_corte) = (m.created_at < v_corte))));
  if v_ambiguo is not null then
    raise exception 'SEPARAR · AMBIGUO: movimiento(s) de caja de un día que apuntan a algo de otro, o de un tipo que no sé repartir: %. No se movió nada.', v_ambiguo;
  end if;

  select string_agg(o.serie || '-' || o.folio, ', ') into v_ambiguo
    from devoluciones d
    join ordenes o on o.id = d.orden_id
   where d.organizacion_id = v_org and d.sesion_caja_id = v_sesion
     and o.sesion_caja_id = v_sesion
     and (d.created_at < v_corte) <> (o.created_at < v_corte);
  if v_ambiguo is not null then
    raise exception 'SEPARAR · AMBIGUO: devolución(es) de un día sobre una cuenta de otro: %. No se movió nada.', v_ambiguo;
  end if;

  select string_agg(h.serie || '-' || h.folio, ', ') into v_ambiguo
    from ordenes h
    join ordenes m on m.id = h.orden_padre_id
   where h.organizacion_id = v_org
     and (h.sesion_caja_id = v_sesion or m.sesion_caja_id = v_sesion)
     and (   (h.created_at < v_corte) <> (m.created_at < v_corte)
          or h.sesion_caja_id is distinct from m.sesion_caja_id and m.sesion_caja_id is not null);
  if v_ambiguo is not null then
    raise exception 'SEPARAR · AMBIGUO: cuenta(s) dividida(s) entre dos días o dos cajas: %. No se movió nada.', v_ambiguo;
  end if;

  -- 4 · LO DE ANTES, medido ya con el candado puesto.
  v_antes := ${totalesSql('x.sesion_caja_id = v_sesion')};
  v_neg_antes := ${totalesDelNegocioSql()};

  -- 5 · Lo que sale: todo lo de antes del corte entre días.
  v_ordenes := array(select o.id from ordenes o where o.organizacion_id = v_org and o.sesion_caja_id = v_sesion and o.created_at < v_corte order by o.id);
  v_pagos   := array(select p.id from pagos p where p.organizacion_id = v_org and p.sesion_caja_id = v_sesion and p.created_at < v_corte order by p.id);
  v_movs    := array(select m.id from movimientos_caja m where m.organizacion_id = v_org and m.sesion_caja_id = v_sesion and m.created_at < v_corte order by m.id);
  v_devs    := array(select d.id from devoluciones d where d.organizacion_id = v_org and d.sesion_caja_id = v_sesion and d.created_at < v_corte order by d.id);
  if cardinality(v_ordenes) + cardinality(v_pagos) + cardinality(v_movs) + cardinality(v_devs) = 0 then
    raise exception 'SEPARAR: la caja no tiene nada de antes del corte entre días. No hay nada que separar.';
  end if;
  -- Lo que hace falta para regresarlo exactamente: cada id, y el updated_at que el disparador va a tocar.
  v_movidas := jsonb_build_object(
    'ordenes', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'updated_at', o.updated_at) order by o.id)
                           from ordenes o where o.id = any(v_ordenes)), '[]'::jsonb),
    'pagos', to_jsonb(v_pagos),
    'movimientos_caja', to_jsonb(v_movs),
    'devoluciones', to_jsonb(v_devs));

  -- El cierre del día olvidado: lo último que pasó en él. La apertura de hoy: un minuto antes de lo
  -- primero de hoy (sin nada de hoy, ahora).
  select max(t) into v_cerrada_en from (
    select o.created_at as t from ordenes o where o.id = any(v_ordenes)
    union all select o.cobrada_en   from ordenes o where o.id = any(v_ordenes)
    union all select o.cerrada_en   from ordenes o where o.id = any(v_ordenes)
    union all select o.cancelada_en from ordenes o where o.id = any(v_ordenes)
    union all select p.created_at from pagos p where p.id = any(v_pagos)
    union all select m.created_at from movimientos_caja m where m.id = any(v_movs)
    union all select d.created_at from devoluciones d where d.id = any(v_devs)) z;
  v_cerrada_en := greatest(v_cerrada_en, s.abierta_en);
  if v_cerrada_en >= v_corte then
    raise exception 'SEPARAR: lo de antes del corte termina después del corte (%). No se movió nada.', v_cerrada_en;
  end if;

  select min(t) into v_primero_hoy from (
    select o.created_at as t from ordenes o where o.organizacion_id = v_org and o.sesion_caja_id = v_sesion and not (o.id = any(v_ordenes))
    union all select o.cobrada_en from ordenes o where o.organizacion_id = v_org and o.sesion_caja_id = v_sesion and not (o.id = any(v_ordenes))
    union all select p.created_at from pagos p where p.organizacion_id = v_org and p.sesion_caja_id = v_sesion and not (p.id = any(v_pagos))
    union all select m.created_at from movimientos_caja m where m.organizacion_id = v_org and m.sesion_caja_id = v_sesion and not (m.id = any(v_movs))
    union all select d.created_at from devoluciones d where d.organizacion_id = v_org and d.sesion_caja_id = v_sesion and not (d.id = any(v_devs))) z;
  v_abierta_hoy := greatest(v_corte, coalesce(v_primero_hoy - interval '1 minute', now()));

  -- 6 · EL FOLIO DEL CORTE, con las dos sentencias de \`tomarFolio\` (repos/folios.ts).
  insert into folios (organizacion_id, sucursal_id, serie, siguiente)
  values (v_org, s.sucursal_id, s.serie, 1)
  on conflict (organizacion_id, sucursal_id, serie) do nothing;
  update folios
     set siguiente = siguiente + 1
   where organizacion_id = v_org
     and sucursal_id = s.sucursal_id
     and serie = s.serie
  returning siguiente - 1 into v_folio;
  if v_folio is null then
    raise exception 'SEPARAR: no se pudo tomar folio para la serie % de la sucursal %.', s.serie, s.sucursal_id;
  end if;

  -- 7 · LA SESIÓN DEL DÍA OLVIDADO, ya cerrada: lo mismo que la abierta, y su corte sin conteo.
  v_nota_cierre := 'Corte hecho por soporte el ' || v_hoy_local || ': la caja no se cerró el ' || v_dia_local
                   || '. Sin conteo de efectivo.';
  -- \`created_at\` es el de la caja original: un corte nace al ABRIR, y Registros lo pone en su
  -- periodo por esa fecha (o por su cierre). Con el de hoy, el corte del día olvidado salía además
  -- en el «Hoy» de Registros. El instante real de esta separación queda en la auditoría.
  insert into sesiones_caja (
    id, created_at, organizacion_id, sucursal_id, terminal_id, lugar, serie, turno,
    empleado_abre_id, empleado_cierra_id, estado, folio, abierta_en, cerrada_en,
    fondo_inicial_centavos, fondo_monedas_centavos, fondo_chicos_centavos, fondo_grandes_centavos,
    fondo_esperado_centavos, saldo_recargas_apertura_centavos, saldo_recargas_cierre_centavos,
    notas_apertura, notas_cierre,
    efectivo_contado_centavos, efectivo_esperado_centavos, diferencia_centavos,
    efectivo_retirado_centavos, bote_contado_centavos)
  values (
    v_nueva, s.created_at, s.organizacion_id, s.sucursal_id, s.terminal_id, s.lugar, s.serie, s.turno,
    s.empleado_abre_id, null, 'cerrada', v_folio, s.abierta_en, v_cerrada_en,
    s.fondo_inicial_centavos, s.fondo_monedas_centavos, s.fondo_chicos_centavos, s.fondo_grandes_centavos,
    s.fondo_esperado_centavos, s.saldo_recargas_apertura_centavos, null,
    s.notas_apertura, v_nota_cierre,
    0, null, null,
    null, null);

  -- 8 · SE MUEVE (no se borra ni se crea nada): cada fila de antes del corte, a la sesión nueva.
  update ordenes set sesion_caja_id = v_nueva
   where organizacion_id = v_org and sesion_caja_id = v_sesion and id = any(v_ordenes);
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_ordenes) then raise exception 'SEPARAR: se movieron % cuentas de %.', v_n, cardinality(v_ordenes); end if;
  update pagos set sesion_caja_id = v_nueva
   where organizacion_id = v_org and sesion_caja_id = v_sesion and id = any(v_pagos);
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_pagos) then raise exception 'SEPARAR: se movieron % pagos de %.', v_n, cardinality(v_pagos); end if;
  update movimientos_caja set sesion_caja_id = v_nueva
   where organizacion_id = v_org and sesion_caja_id = v_sesion and id = any(v_movs);
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_movs) then raise exception 'SEPARAR: se movieron % movimientos de %.', v_n, cardinality(v_movs); end if;
  update devoluciones set sesion_caja_id = v_nueva
   where organizacion_id = v_org and sesion_caja_id = v_sesion and id = any(v_devs);
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_devs) then raise exception 'SEPARAR: se movieron % devoluciones de %.', v_n, cardinality(v_devs); end if;

  -- 9 · EL ARQUEO del corte del día olvidado, el de \`arqueoDeSesion\`: la suma de sus movimientos.
  select coalesce(sum(m.monto_centavos), 0) into v_esperado
    from movimientos_caja m where m.organizacion_id = v_org and m.sesion_caja_id = v_nueva;
  update sesiones_caja set efectivo_esperado_centavos = v_esperado
   where id = v_nueva and organizacion_id = v_org and estado = 'cerrada';

  -- 10 · LA CAJA DE HOY: sigue abierta, desde un minuto antes de lo primero de hoy, sin fondo (el
  --      de $ del día olvidado se fue con su apertura).
  v_nota_apertura := 'Separada por soporte el ' || v_hoy_local || ' de la caja del ' || v_dia_local;
  -- Y nace cuando abre (\`created_at\` = apertura), como toda caja: Registros la pone en su periodo
  -- por esa fecha, y con la del día olvidado su corte de esta noche salía también en aquel día.
  update sesiones_caja
     set abierta_en = v_abierta_hoy,
         created_at = v_abierta_hoy,
         fondo_inicial_centavos = 0,
         fondo_monedas_centavos = 0,
         fondo_chicos_centavos = 0,
         fondo_grandes_centavos = 0,
         fondo_esperado_centavos = 0,
         notas_apertura = case when s.notas_apertura is null or btrim(s.notas_apertura) = ''
                               then v_nota_apertura
                               else s.notas_apertura || ' · ' || v_nota_apertura end
   where id = v_sesion and organizacion_id = v_org and estado = 'abierta';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'SEPARAR: la caja de hoy no quedó como debía (% filas).', v_n; end if;
  select coalesce(sum(m.monto_centavos), 0) into v_esperado_hoy
    from movimientos_caja m where m.organizacion_id = v_org and m.sesion_caja_id = v_sesion;

  -- 11 · LA CUENTA DEL DINERO, dentro de la misma transacción. Si algo no cuadra, se regresa todo.
  v_despues := ${totalesSql('x.sesion_caja_id in (v_sesion, v_nueva)')};
  v_domingo := ${totalesSql('x.sesion_caja_id = v_nueva')};
  v_hoy     := ${totalesSql('x.sesion_caja_id = v_sesion')};
  v_neg_despues := ${totalesDelNegocioSql()};
  if v_antes <> v_despues then
    raise exception 'SEPARAR: NO CUADRA. Antes % · después %. Se regresó todo.', v_antes, v_despues;
  end if;
  if v_neg_antes <> v_neg_despues then
    raise exception 'SEPARAR: NO CUADRA el negocio. Antes % · después %. Se regresó todo.', v_neg_antes, v_neg_despues;
  end if;
  if (v_domingo->>'cuentas')::bigint <> cardinality(v_ordenes)
     or (v_domingo->>'pagos')::bigint <> cardinality(v_pagos)
     or (v_domingo->>'movimientos')::bigint <> cardinality(v_movs)
     or (v_domingo->>'devoluciones')::bigint <> cardinality(v_devs) then
    raise exception 'SEPARAR: la caja del día olvidado no tiene lo que se movió (%). Se regresó todo.', v_domingo;
  end if;
  if exists (select 1 from ordenes x where x.sesion_caja_id = v_nueva and x.created_at >= v_corte)
     or exists (select 1 from pagos x where x.sesion_caja_id = v_nueva and x.created_at >= v_corte)
     or exists (select 1 from movimientos_caja x where x.sesion_caja_id = v_nueva and x.created_at >= v_corte)
     or exists (select 1 from devoluciones x where x.sesion_caja_id = v_nueva and x.created_at >= v_corte) then
    raise exception 'SEPARAR: algo de hoy quedó en la caja del día olvidado. Se regresó todo.';
  end if;
  if exists (select 1 from ordenes x where x.sesion_caja_id = v_sesion and x.created_at < v_corte)
     or exists (select 1 from pagos x where x.sesion_caja_id = v_sesion and x.created_at < v_corte)
     or exists (select 1 from movimientos_caja x where x.sesion_caja_id = v_sesion and x.created_at < v_corte)
     or exists (select 1 from devoluciones x where x.sesion_caja_id = v_sesion and x.created_at < v_corte) then
    raise exception 'SEPARAR: algo de antes del corte se quedó en la caja de hoy. Se regresó todo.';
  end if;
  if v_esperado <> (v_domingo->>'efectivo')::bigint or v_esperado_hoy <> (v_hoy->>'efectivo')::bigint
     or v_esperado + v_esperado_hoy <> (v_antes->>'efectivo')::bigint then
    raise exception 'SEPARAR: el efectivo esperado no cuadra (% + % <> %). Se regresó todo.', v_esperado, v_esperado_hoy, v_antes->>'efectivo';
  end if;
  if not exists (select 1 from sesiones_caja x where x.id = v_nueva and x.estado = 'cerrada'
                   and x.folio = v_folio and x.efectivo_esperado_centavos = v_esperado
                   and x.cerrada_en >= x.abierta_en)
     or not exists (select 1 from sesiones_caja x where x.id = v_sesion and x.estado = 'abierta'
                   and x.abierta_en = v_abierta_hoy and x.created_at = v_abierta_hoy
                   and x.fondo_inicial_centavos = 0) then
    raise exception 'SEPARAR: las dos sesiones no quedaron como debían. Se regresó todo.';
  end if;

  v_reporte := jsonb_build_object(
    'v', 1,
    'ensayo', v_ensayo,
    'correlacion', v_correlacion,
    'corte_entre_dias', v_corte,
    'cuadra', true,
    'antes', v_antes,
    'despues', v_despues,
    'negocio_antes', v_neg_antes,
    'negocio_despues', v_neg_despues,
    'dia_olvidado', jsonb_build_object(
       'sesion', v_nueva, 'serie', s.serie, 'folio', v_folio,
       'abierta_en', s.abierta_en, 'cerrada_en', v_cerrada_en,
       'fondo', s.fondo_inicial_centavos, 'efectivo_esperado', v_esperado,
       'efectivo_contado', null, 'nota_cierre', v_nota_cierre, 'totales', v_domingo),
    'hoy', jsonb_build_object(
       'sesion', v_sesion, 'abierta_en_antes', s.abierta_en, 'abierta_en', v_abierta_hoy,
       'fondo_antes', s.fondo_inicial_centavos, 'fondo', 0, 'efectivo_esperado', v_esperado_hoy,
       'nota_apertura', v_nota_apertura, 'totales', v_hoy));

  -- 12 · LA AUDITORÍA: quién, cuándo, qué se movió (cada id, para regresarlo) y los totales.
  insert into auditoria (organizacion_id, identidad_id, terminal_id, accion, entidad, entidad_id, payload, correlation_id)
  values
    (v_org, v_identidad, null, '${ACCION_DE_SEPARAR}', 'sesion_caja', v_nueva,
     jsonb_build_object('v', 1, 'comando', '${ACCION_DE_SEPARAR}', 'ticket', 'DP-26', 'persona', v_persona,
                        'papel', 'corte del día olvidado', 'sesionOriginal', v_sesion,
                        'sesionAntes', to_jsonb(s), 'movidas', v_movidas, 'reporte', v_reporte),
     v_correlacion),
    (v_org, v_identidad, null, '${ACCION_DE_SEPARAR}', 'sesion_caja', v_sesion,
     jsonb_build_object('v', 1, 'comando', '${ACCION_DE_SEPARAR}', 'ticket', 'DP-26', 'persona', v_persona,
                        'papel', 'caja de hoy', 'sesionDelDiaOlvidado', v_nueva,
                        'sesionAntes', to_jsonb(s), 'reporte', v_reporte),
     v_correlacion);

  if v_ensayo then
    raise exception '${MARCA_DE_ENSAYO} %', v_reporte::text;
  end if;
end
$separar$;
select payload -> 'reporte' as reporte
  from auditoria
 where correlation_id = ${corr}
   and accion = '${ACCION_DE_SEPARAR}'
   and payload ->> 'papel' = 'corte del día olvidado';
${FIN_DEL_TEXTO}
`;
  return { sql: sql.replaceAll(MARCA_DE_HUELLA, huellaDelTexto(sql)), correlacion };
}

/**
 * DP-26 · LA ALTA DE LA CAJA DE HOY, para una separación hecha antes de que el bloque de arriba la
 * pusiera (la del 28-11-2026). La caja que se quedó abierta conservaba el `created_at` del día
 * olvidado, y Registros lista un corte por su alta O por su cierre: el de esta noche habría salido
 * también en aquel día. Esto sólo iguala `created_at` a `abierta_en` —como nace toda caja— y lo
 * audita; no toca dinero. Exige la auditoría de la separación y la caja todavía abierta.
 *
 * @param {{ organizacionId: string, sesionId: string, correlacionDeLaSeparacion: string,
 *           persona: string, ensayo?: boolean, correlacion?: string }} datos
 */
export function sqlDeAlinearLaAltaDeHoy(datos) {
  const correlacion = datos.correlacion ?? randomUUID();
  const ensayo = datos.ensayo !== false;
  const org = uuidLiteral(datos.organizacionId, '--org');
  const sesion = uuidLiteral(datos.sesionId, '--sesion');
  const corr = uuidLiteral(correlacion, 'correlación');
  const separacion = uuidLiteral(datos.correlacionDeLaSeparacion, '--alinear-alta');
  if (typeof datos.persona !== 'string' || datos.persona.trim() === '') {
    throw new Error('--persona: falta quién lo hace.');
  }
  const persona = textoLiteral(datos.persona);
  const sql = `-- DP-26 · alinear la alta de la caja de hoy · ${ensayo ? 'ENSAYO (revierte)' : 'EN SERIO'} · correlación ${correlacion}
do $alinear$
declare
  v_org        constant uuid    := ${org};
  v_sesion     constant uuid    := ${sesion};
  v_ensayo     constant boolean := ${ensayo ? 'true' : 'false'};
  v_huella     constant text    := '${MARCA_DE_HUELLA}';
  v_identidad  uuid;
  s            sesiones_caja%rowtype;
  v_reporte    jsonb;
begin
  if md5(regexp_replace(replace(split_part(current_query(), '-- FIN' || '-DP26', 1), v_huella, ''),
                        '\\s+', '', 'g')) <> v_huella then
    raise exception 'ALINEAR: este texto no es exactamente el que escribió el guion (huella %). No se tocó nada.', v_huella;
  end if;
  perform set_config('lock_timeout', '15s', true);

  select i.id into v_identidad
    from empleos e
    join personas p on p.id = e.persona_id
    join identidades i on i.persona_id = p.id
   where e.organizacion_id = v_org and e.rol = 'dueno' and p.nombre = ${persona}
   order by e.activo desc
   limit 1;
  if v_identidad is null then
    raise exception 'ALINEAR: «%» no es dueño de este negocio.', ${persona};
  end if;

  -- El candado del cierre, igual que al separar.
  perform 1
     from sesiones_caja c
    where c.organizacion_id = v_org
      and c.estado = 'abierta'
      and c.sucursal_id = (select x.sucursal_id from sesiones_caja x
                            where x.id = v_sesion and x.organizacion_id = v_org)
    order by c.id
      for update;
  select * into s from sesiones_caja where id = v_sesion and organizacion_id = v_org for update;
  if not found or s.estado <> 'abierta' then
    raise exception 'ALINEAR: la caja % no está abierta. No se toca.', v_sesion;
  end if;
  if not exists (select 1 from auditoria a
                  where a.organizacion_id = v_org and a.correlation_id = ${separacion}
                    and a.accion = '${ACCION_DE_SEPARAR}' and a.entidad_id = v_sesion
                    and a.payload ->> 'papel' = 'caja de hoy') then
    raise exception 'ALINEAR: la caja % no salió de una separación con la correlación dada. No se toca.', v_sesion;
  end if;
  if s.created_at >= s.abierta_en then
    raise exception 'ALINEAR: la caja ya nace cuando abre (% / %). No hay nada que hacer.', s.created_at, s.abierta_en;
  end if;

  update sesiones_caja set created_at = s.abierta_en
   where id = v_sesion and organizacion_id = v_org and estado = 'abierta';

  v_reporte := jsonb_build_object('v', 1, 'ensayo', v_ensayo, 'sesion', v_sesion,
                                  'created_at_antes', s.created_at, 'created_at', s.abierta_en,
                                  'abierta_en', s.abierta_en, 'separacion', ${separacion});
  insert into auditoria (organizacion_id, identidad_id, terminal_id, accion, entidad, entidad_id, payload, correlation_id)
  values (v_org, v_identidad, null, '${ACCION_DE_SEPARAR}', 'sesion_caja', v_sesion,
          jsonb_build_object('v', 1, 'comando', '${ACCION_DE_SEPARAR}', 'ticket', 'DP-26', 'persona', ${persona},
                             'papel', 'alta de la caja de hoy', 'reporte', v_reporte),
          ${corr});
  if v_ensayo then
    raise exception '${MARCA_DE_ENSAYO} %', v_reporte::text;
  end if;
end
$alinear$;
select payload -> 'reporte' as reporte
  from auditoria
 where correlation_id = ${corr} and payload ->> 'papel' = 'alta de la caja de hoy';
${FIN_DEL_TEXTO}
`;
  return { sql: sql.replaceAll(MARCA_DE_HUELLA, huellaDelTexto(sql)), correlacion };
}

/**
 * Antes de tocar nada: TODAS las filas que la separación modifica (y las de la caja que no), en
 * un JSON. Sólo lee.
 */
export function sqlDelRespaldo({ organizacionId, sesionId }) {
  const org = uuidLiteral(organizacionId, '--org');
  const sesion = uuidLiteral(sesionId, '--sesion');
  return `-- DP-26 · respaldo antes de separar (sólo lee)
select jsonb_build_object(
  'v', 1,
  'leido_en', now(),
  'organizacion_id', ${org},
  'sesion_caja_id', ${sesion},
  'sesiones_caja', (select jsonb_agg(to_jsonb(t)) from sesiones_caja t where t.organizacion_id = ${org} and t.id = ${sesion}),
  'folios', (select jsonb_agg(to_jsonb(t) order by t.serie) from folios t where t.organizacion_id = ${org}),
  'ordenes', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from ordenes t where t.organizacion_id = ${org} and t.sesion_caja_id = ${sesion}), '[]'),
  'pagos', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from pagos t where t.organizacion_id = ${org} and t.sesion_caja_id = ${sesion}), '[]'),
  'movimientos_caja', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from movimientos_caja t where t.organizacion_id = ${org} and t.sesion_caja_id = ${sesion}), '[]'),
  'devoluciones', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from devoluciones t where t.organizacion_id = ${org} and t.sesion_caja_id = ${sesion}), '[]')
)::text as respaldo;
`;
}

/**
 * Después: la verificación de SÓLO LECTURA, con los mismos números que el reporte, leídos de nuevo
 * de la base (no de lo que dijo el guion).
 */
export function sqlDeLaVerificacion({ organizacionId, sesionId, correlacion }) {
  const corr = uuidLiteral(correlacion, 'correlación');
  const org = uuidLiteral(organizacionId, '--org');
  const sesion = uuidLiteral(sesionId, '--sesion');
  const totales = (donde) =>
    totalesSql(donde)
      .replaceAll('v_org', org)
      .replaceAll('v_sesion', sesion)
      .replaceAll('v_nueva', 'a.nueva');
  return `-- DP-26 · verificación después de separar (sólo lee)
with a as (
  select entidad_id as nueva, payload -> 'reporte' as reporte
    from auditoria
   where correlation_id = ${corr} and accion = '${ACCION_DE_SEPARAR}'
     and payload ->> 'papel' = 'corte del día olvidado'
)
select jsonb_build_object(
  'auditoria', (select count(*) from auditoria where correlation_id = ${corr}),
  'dia_olvidado', (select jsonb_build_object('sesion', x.id, 'estado', x.estado, 'serie', x.serie, 'folio', x.folio,
                     'abierta_en', x.abierta_en, 'cerrada_en', x.cerrada_en, 'fondo', x.fondo_inicial_centavos,
                     'efectivo_esperado', x.efectivo_esperado_centavos, 'efectivo_contado', x.efectivo_contado_centavos,
                     'diferencia', x.diferencia_centavos, 'notas_cierre', x.notas_cierre,
                     'arqueo', (select coalesce(sum(m.monto_centavos), 0) from movimientos_caja m where m.sesion_caja_id = x.id),
                     'totales', ${totales('x.sesion_caja_id = a.nueva')})
                   from sesiones_caja x where x.id = a.nueva),
  'hoy', (select jsonb_build_object('sesion', x.id, 'estado', x.estado, 'abierta_en', x.abierta_en,
                     'fondo', x.fondo_inicial_centavos, 'notas_apertura', x.notas_apertura,
                     'arqueo', (select coalesce(sum(m.monto_centavos), 0) from movimientos_caja m where m.sesion_caja_id = x.id),
                     'totales', ${totales('x.sesion_caja_id = v_sesion')})
            from sesiones_caja x where x.id = ${sesion}),
  'juntas', ${totales('x.sesion_caja_id in (v_sesion, a.nueva)')},
  'reporte_guardado', a.reporte
) as verificacion
from a;
`;
}
