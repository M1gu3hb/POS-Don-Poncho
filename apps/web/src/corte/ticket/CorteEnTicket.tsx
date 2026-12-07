import type { CSSProperties, Ref } from 'react';

import {
  ESCALA_EN_PANTALLA,
  LINEA_GRUESA,
  LINEA_TERMICA,
  estiloDelLienzo,
  letraTermica,
  puntosDelLienzo,
} from '~/impresion/termico/estilo';

import {
  valorEnTexto,
  type PapelDelCorte,
  type RenglonDelPapel,
  type SeccionDelPapel,
} from './renglones-del-papel.ts';

/**
 * DP-27 · EL CORTE DE CAJA EN EL ROLLO (58 u 80 mm), con el estilo térmico de DP-20.
 *
 * El molde es `PreCuentaTicket`: `.ticket-printable.ticket-termico.thermal-{58|80}` con
 * `data-documento="corte"` (las copias y el «¿este aparato lo imprime?» salen de ahí) y adentro el
 * lienzo `data-lienzo-termico`, medido en puntos de la impresora: el MISMO nodo es el que se ve, el
 * que dibuja la app en 1 bit y el que imprime el navegador. Negro puro, letra gruesa, separadores
 * sólidos y nunca menos de `LETRA_MINIMA`. Cada renglón cabe en una línea: lo que no, se recorta.
 * Qué sale y en qué orden lo decide `corteEnTicket` (puro); aquí sólo se pinta.
 */
export interface CorteEnTicketProps {
  readonly papel: PapelDelCorte;
  /** Los puntos del perfil del aparato; sin perfil, los del rollo (384 o 576). */
  readonly puntos?: number | null;
  /** Sólo el lienzo, a su tamaño en puntos (para dibujarlo), sin el marco de la pantalla. */
  readonly soloLienzo?: boolean;
  readonly ref?: Ref<HTMLDivElement>;
}

const px = (n: number): string => `${String(n)}px`;

/** Un renglón que nunca se parte en dos: lo que no cabe se corta con «…». */
const UNA_LINEA: CSSProperties = {
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  minWidth: 0,
};
const FIJO: CSSProperties = { whiteSpace: 'nowrap', flex: 'none' };
const FILA: CSSProperties = { display: 'flex', gap: '8px', alignItems: 'baseline' };

function Renglon({
  renglon,
  chica,
  grande,
}: {
  renglon: RenglonDelPapel;
  chica: number;
  grande: number;
}) {
  if (renglon.tipo === 'linea') {
    return (
      <div data-renglon style={{ ...UNA_LINEA, fontSize: px(chica) }}>
        {renglon.texto}
      </div>
    );
  }
  if (renglon.tipo === 'venta') {
    return (
      <div data-renglon data-venta style={{ ...FILA, fontSize: px(chica) }}>
        <span style={FIJO}>{renglon.folio}</span>
        {renglon.mesa === null ? null : (
          <span style={{ ...FIJO, width: '3.4em' }}>{renglon.mesa}</span>
        )}
        <span style={{ ...UNA_LINEA, flex: 1 }}>{renglon.atendio}</span>
        {/* La forma de pago en su columna: EF, TAR y MIX quedan uno debajo del otro. */}
        <span style={{ ...FIJO, width: '2.4em' }}>{renglon.pago}</span>
        <span style={{ ...FIJO, textAlign: 'right' }}>
          {valorEnTexto({ tipo: 'pesos', centavos: renglon.centavos })}
        </span>
      </div>
    );
  }
  const enGrande = renglon.grande === true;
  return (
    <div
      data-renglon
      data-grande={enGrande ? '' : undefined}
      style={{
        ...FILA,
        // Lo grande (la DIFERENCIA, el TOTAL) nunca se corta: si no cabe, el importe baja.
        flexWrap: enGrande ? 'wrap' : 'nowrap',
        fontSize: px(enGrande ? grande : chica),
        fontWeight: enGrande ? 900 : 700,
      }}
    >
      <span style={enGrande ? FIJO : { ...UNA_LINEA, flex: 1 }}>{renglon.etiqueta}</span>
      {renglon.detalle === undefined ? null : (
        <span style={{ ...FIJO, fontSize: px(chica) }}>{renglon.detalle}</span>
      )}
      <span style={{ ...FIJO, marginLeft: 'auto', textAlign: 'right' }}>
        {valorEnTexto(renglon.valor)}
      </span>
    </div>
  );
}

function Seccion({
  seccion,
  chica,
  grande,
}: {
  seccion: SeccionDelPapel;
  chica: number;
  grande: number;
}) {
  return (
    <section
      data-seccion={seccion.clave}
      style={{
        borderTop: seccion.separador === 'grueso' ? LINEA_GRUESA : LINEA_TERMICA,
        paddingTop: '4px',
        marginTop: '4px',
      }}
    >
      {seccion.titulo === null ? null : (
        <div data-renglon style={{ ...UNA_LINEA, fontWeight: 900 }}>
          {seccion.titulo}
        </div>
      )}
      {seccion.renglones.map((renglon, i) => (
        <Renglon key={i} renglon={renglon} chica={chica} grande={grande} />
      ))}
    </section>
  );
}

export function CorteEnTicket({ papel, puntos, soloLienzo = false, ref }: CorteEnTicketProps) {
  const ancho = papel.ancho;
  const enPuntos = puntosDelLienzo(ancho, puntos);
  const letra = letraTermica(ancho);
  const lienzo = (
    <div
      data-lienzo-termico
      style={{ ...estiloDelLienzo(ancho, enPuntos), zoom: soloLienzo ? 1 : ESCALA_EN_PANTALLA }}
    >
      <header style={{ textAlign: 'center', paddingBottom: '4px' }}>
        <div style={{ fontWeight: 900, fontSize: px(letra.fuerte), lineHeight: 1.1 }}>
          {papel.negocio.toLocaleUpperCase('es-MX')}
        </div>
        <div data-renglon style={{ ...FILA, fontWeight: 900, fontSize: px(letra.fuerte) }}>
          <span style={{ ...UNA_LINEA, flex: 1, textAlign: 'left' }}>{papel.titulo}</span>
          <span style={FIJO}>{papel.folio}</span>
        </div>
      </header>
      <div style={{ fontSize: px(letra.chica) }}>
        {papel.aparato === null ? null : (
          <div data-renglon style={UNA_LINEA}>
            {papel.aparato}
          </div>
        )}
        {papel.encabezado.map((linea) => (
          <div key={linea} data-renglon style={UNA_LINEA}>
            {linea}
          </div>
        ))}
        {papel.nota === null ? null : (
          <p data-nota style={{ margin: 0 }}>
            Nota: {papel.nota}
          </p>
        )}
      </div>
      {papel.sinConteo ? (
        <div
          data-sin-conteo
          style={{
            border: LINEA_GRUESA,
            textAlign: 'center',
            fontWeight: 900,
            fontSize: px(letra.fuerte),
            padding: '4px',
            margin: '6px 0',
          }}
        >
          SIN CONTEO DE EFECTIVO
        </div>
      ) : null}
      {papel.secciones.map((seccion) => (
        <Seccion
          key={seccion.clave}
          seccion={seccion}
          chica={letra.chica}
          // En 58 mm la letra del total no deja lugar al importe: lo grande va a la letra fuerte.
          grande={ancho === 58 ? letra.fuerte : letra.total}
        />
      ))}
      <footer style={{ borderTop: LINEA_TERMICA, marginTop: '4px', paddingTop: '18px' }}>
        {papel.pie.map((linea) => (
          <div key={linea} data-renglon style={{ ...UNA_LINEA, fontSize: px(letra.chica) }}>
            {linea}
          </div>
        ))}
      </footer>
    </div>
  );

  if (soloLienzo) return lienzo;

  return (
    <div
      ref={ref}
      className={`ticket-printable ticket-termico thermal-${String(ancho)} mx-auto`}
      data-puntos={enPuntos}
      data-documento="corte"
      style={{ width: px(enPuntos * ESCALA_EN_PANTALLA), maxWidth: '100%' }}
    >
      {lienzo}
    </div>
  );
}
