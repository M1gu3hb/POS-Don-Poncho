'use client';

import { Aviso, EsqueletoDeLista, Superficie, Vacio } from '@morphiqpos/ui/sistema';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useState } from 'react';

import { invocarComando } from '~/cliente/api';

import {
  agrupar,
  cuentaDicha,
  NOMBRE_DEL_DOCUMENTO,
  nombreDelFallo,
  ticketsContraCuentas,
  type Agrupar,
  type ImpresionesDelServidor,
} from './impresiones-del-servidor.ts';

/**
 * DP-30 · «IMPRESIONES» en Registros: del periodo de arriba, qué papeles salieron de verdad, en qué
 * aparato y quién los mandó. «Salió» = la impresora recibió el documento completo y no reportó error;
 * «sin confirmar» = se imprimió con el diálogo del navegador, que no avisa si se canceló.
 */

const VISTAS: readonly (readonly [Agrupar, string])[] = [
  ['aparato', 'Por aparato'],
  ['persona', 'Por persona'],
];

const CLASE_DE_BOTON =
  'min-h-[max(2.75rem,var(--altura-control))] rounded-md border px-(--espacio-3) text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-anillo/60';

export function Impresiones({
  peticion,
}: {
  readonly peticion: { readonly desde: string; readonly hasta: string };
}) {
  const [vista, setVista] = useState<Agrupar>('aparato');
  const lectura = useQuery({
    queryKey: ['registros_impresiones', peticion],
    queryFn: ({ signal }) =>
      invocarComando<ImpresionesDelServidor>('/api/registros/impresiones', peticion, { signal }),
    placeholderData: (anterior) => anterior,
  });
  const datos = lectura.data;

  return (
    <Superficie
      como="section"
      aria-labelledby="impresiones-titulo"
      className="flex flex-col gap-(--espacio-3)"
    >
      <div className="flex flex-wrap items-center justify-between gap-(--espacio-2)">
        <h2 id="impresiones-titulo" className="text-base font-semibold">
          Impresiones
        </h2>
        <div role="group" aria-label="Cómo verlas" className="flex gap-(--espacio-2)">
          {VISTAS.map(([id, texto]) => (
            <button
              key={id}
              type="button"
              aria-pressed={vista === id}
              onClick={() => {
                setVista(id);
              }}
              className={`${CLASE_DE_BOTON} ${vista === id ? 'border-primario bg-primario text-primario-texto' : 'border-borde-fuerte bg-superficie'}`}
            >
              {texto}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-texto-sutil">
        «Salió»: la impresora recibió el papel completo y no marcó error. «Sin confirmar»: se
        imprimió con la ventana del navegador, que no avisa si se canceló.
      </p>
      {lectura.isPending ? (
        <EsqueletoDeLista filas={3} />
      ) : lectura.isError || datos === undefined ? (
        <Aviso
          tono="peligro"
          titulo="No se pudieron leer las impresiones. Vuelve a elegir el periodo."
        />
      ) : (
        <Contenido datos={datos} vista={vista} />
      )}
    </Superficie>
  );
}

function Contenido({
  datos,
  vista,
}: {
  readonly datos: ImpresionesDelServidor;
  readonly vista: Agrupar;
}) {
  const grupos = agrupar(datos.renglones, vista);
  return (
    <div className="flex flex-col gap-(--espacio-3)">
      <p className="text-sm font-medium" data-prueba="impresiones-tickets">
        {ticketsContraCuentas(datos)}
      </p>
      {grupos.length === 0 ? (
        <Vacio
          tamano="compacto"
          icono={<Printer />}
          titulo="No hay impresiones registradas en este periodo."
        />
      ) : (
        <ul className="flex flex-col divide-y divide-borde" data-prueba="impresiones-grupos">
          {grupos.map((g) => (
            <li key={g.nombre} className="flex flex-col gap-(--espacio-1) py-(--espacio-2) text-sm">
              <span className="font-medium">{g.nombre}</span>
              {g.documentos.map((d) => (
                <span
                  key={d.documento}
                  className="flex justify-between gap-(--espacio-3) text-xs text-texto-sutil"
                >
                  <span>{NOMBRE_DEL_DOCUMENTO[d.documento]}</span>
                  <span className="text-right tabular-nums">{cuentaDicha(d)}</span>
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {datos.fallos.length > 0 && (
        <Aviso
          tono="atencion"
          titulo={`Por qué no salieron: ${datos.fallos
            .map((f) => `${nombreDelFallo(f.codigo)} (${String(f.veces)})`)
            .join(', ')}`}
        />
      )}
    </div>
  );
}
