export type Barra = {
  label: string
  value: number
  /** Dato secundario junto al valor (p. ej. el tiempo promedio). */
  detail?: string
}

type Props = {
  items: Barra[]
  format: (v: number) => string
  /** Qué decir si no hay nada que mostrar. */
  empty: string
}

/**
 * Barras horizontales ordenadas, todas del mismo color: las categorías no tienen orden propio,
 * así que el largo ya dice todo y el color no repite el valor. El número va en la punta.
 */
export function RankedBars({ items, format, empty }: Props) {
  if (items.length === 0) return <p className="vacio">{empty}</p>
  const max = Math.max(...items.map((i) => i.value))
  return (
    <ol className="barras">
      {items.map((item) => (
        <li key={item.label} title={`${item.label}: ${format(item.value)}${item.detail ? ` · ${item.detail}` : ''}`}>
          <span className="barras-nombre">{item.label}</span>
          <span className="barras-pista">
            <span className="barras-barra" style={{ width: `${max > 0 ? Math.max(0.5, (item.value / max) * 100) : 0}%` }} />
          </span>
          <span className="barras-valor">
            {format(item.value)}
            {item.detail && <small>{item.detail}</small>}
          </span>
        </li>
      ))}
    </ol>
  )
}
