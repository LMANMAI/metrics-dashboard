import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { Tabla } from './TimeChart.tsx'

type Props = {
  title: string
  /** Qué se está midiendo y en qué unidad, en una línea. */
  subtitle?: string
  /** Columnas que ocupa de las 12 de la grilla. */
  span?: 3 | 4 | 6 | 8 | 12
  /** Los mismos datos como tabla; si está, el panel ofrece cambiar de vista. */
  table?: () => Tabla
  children: ReactNode
}

/** Una celda de la grilla: título, qué mide, y el gráfico o su tabla equivalente. */
export function Panel({ title, subtitle, span = 6, table, children }: Props) {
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
    </section>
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
