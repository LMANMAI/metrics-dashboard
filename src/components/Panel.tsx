import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { Tabla } from './TimeChart.tsx'

type Props = {
  title: string
  /** Qué busca mostrar el gráfico, en una línea y en palabras simples. */
  subtitle?: string
  /** Cómo leerlo: qué es normal y qué conviene revisar. Se despliega a pedido. */
  pista?: string
  /** Columnas que ocupa de las 12 de la grilla. */
  span?: 3 | 4 | 6 | 8 | 12
  /** Los mismos datos como tabla; si está, el panel ofrece cambiar de vista. */
  table?: () => Tabla
  children: ReactNode
}

/** Una celda de la grilla: título, para qué sirve, el gráfico (o su tabla) y cómo leerlo. */
export function Panel({ title, subtitle, pista, span = 6, table, children }: Props) {
  const [verTabla, setVerTabla] = useState(false)
  const id = useId()
  return (
    <section className={`panel span-${span}`} aria-labelledby={id}>
      <header className="panel-cabecera">
        <div>
          <h3 id={id}>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {table && (
          <button type="button" className="boton-vista" aria-pressed={verTabla} onClick={() => setVerTabla((v) => !v)}>
            {verTabla ? 'Ver gráfico' : 'Ver tabla'}
          </button>
        )}
      </header>
      {verTabla && table ? <TablaDeDatos tabla={table()} /> : children}
      {pista && (
        <details className="pista">
          <summary>Cómo leerlo</summary>
          <p>{pista}</p>
        </details>
      )}
    </section>
  )
}

/**
 * Los gráficos secundarios de una sección, plegados: primero se ve lo importante y el
 * detalle se abre solo si hace falta.
 */
export function MasDetalle({ texto, children }: { texto: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  const id = useId()
  return (
    <div className="detalle">
      <button type="button" className="boton-detalle" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto((a) => !a)}>
        <span className="boton-detalle-flecha" aria-hidden="true" />
        {abierto ? 'Ocultar el detalle' : texto}
      </button>
      {abierto && (
        <div id={id} className="grilla">
          {children}
        </div>
      )}
    </div>
  )
}

export function TablaDeDatos({ tabla }: { tabla: Tabla }) {
  return (
    <div className="tabla-scroll" tabIndex={0}>
      <table className="tabla">
        <thead>
          <tr>
            {tabla.columnas.map((c, i) => (
              <th key={c} scope="col" className={i > 0 ? 'num' : undefined}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabla.filas.length === 0 && (
            <tr>
              <td colSpan={tabla.columnas.length} className="vacio">
                Sin datos en este rango
              </td>
            </tr>
          )}
          {tabla.filas.map((fila, i) => (
            <tr key={i}>
              {fila.map((celda, j) => (
                <td key={j} className={j > 0 ? 'num' : undefined}>
                  {celda}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
