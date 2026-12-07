/** Íconos de trazo, siempre junto a un texto o con aria-label en el botón: nunca solos. */

type Props = { className?: string }

const trazo = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

export function IconoActualizar({ className }: Props) {
  return (
    <svg {...trazo} className={className}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

export function IconoSol({ className }: Props) {
  return (
    <svg {...trazo} className={className}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  )
}

export function IconoLuna({ className }: Props) {
  return (
    <svg {...trazo} className={className}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  )
}

/** El mismo dibujo que el favicon: la marca del tablero. */
export function Marca() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" className="marca">
      <rect width="32" height="32" rx="7" fill="#7DD4F5" />
      <path d="M6 21l6-7 5 4 9-10" fill="none" stroke="#0A1F44" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
