import { escala } from '../lib/derive.ts'

/** Una proporción contra su límite. La pista es un paso más claro del mismo tono que el relleno. */
export function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  const fraccion = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  return (
    <div className="medidor">
      <div className="medidor-texto">
        <span>{label}</span>
        <strong>{text}</strong>
      </div>
      <div className="medidor-pista" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text}>
        <span style={{ width: `${fraccion * 100}%` }} />
      </div>
    </div>
  )
}

type StatProps = {
  label: string
  value: string
  /** Cambio dentro del rango, ya redactado ("+12 en la última hora"). */
  delta?: string
  /** Serie para la mini línea de tendencia. */
  trend?: (number | null)[]
}

/** Un número que se lee solo: valor, cuánto cambió y una línea de tendencia sin ejes. */
export function Stat({ label, value, delta, trend }: StatProps) {
  const puntos = (trend ?? []).filter((v): v is number => v !== null)
  let camino = ''
  if (puntos.length > 1) {
    const min = Math.min(...puntos)
    const { tope } = escala(Math.max(...puntos) - min)
    camino = puntos.map((v, i) => `${i ? 'L' : 'M'}${(i / (puntos.length - 1)) * 120},${30 - ((v - min) / tope) * 26}`).join('')
  }
  return (
    <div className="cifra">
      <span className="cifra-nombre">{label}</span>
      <strong className="cifra-valor">{value}</strong>
      {delta && <span className="cifra-delta">{delta}</span>}
      {camino && (
        <svg viewBox="0 0 120 32" preserveAspectRatio="none" className="cifra-tendencia" aria-hidden="true">
          <path d={camino} fill="none" stroke="var(--serie-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </div>
  )
}
