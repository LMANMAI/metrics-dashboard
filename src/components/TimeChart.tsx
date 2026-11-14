import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, RefObject } from 'react'
import type { Bucket } from '../lib/derive.ts'
import { escala } from '../lib/derive.ts'
import { diaDe, eje, horaDe, intervalo } from '../lib/format.ts'

export type ChartSeries = {
  key: string
  label: string
  /** Un color de `palette.ts` (variable CSS). */
  color: string
  /** Un valor por intervalo; null es "sin dato" y deja un hueco en la línea. */
  values: (number | null)[]
}

type Props = {
  buckets: Bucket[]
  step: number
  series: ChartSeries[]
  /** line: una línea por serie. area: una sola serie con relleno suave. stack: columnas apiladas. */
  mode: 'line' | 'area' | 'stack'
  /** Cómo se escribe un valor en el tooltip. */
  format: (v: number) => string
  /** Cómo se escribe una marca del eje (por defecto, el número compacto). */
  axisFormat?: (v: number) => string
  /** Nombre de la fila de total en el tooltip de un gráfico apilado. */
  totalLabel?: string
  /** Descripción para lectores de pantalla. */
  label: string
  height?: number
  /** Techo mínimo del eje (p. ej. 1 para un porcentaje que casi nunca llega al 100 %). */
  minTop?: number
}

const M = { top: 10, right: 14, bottom: 24 }
const DIA = 86400

/** Ancho del contenedor, para dibujar el SVG en píxeles reales (texto nítido, marcas de 2 px). */
function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth)
    const obs = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return [ref, width]
}

/** Marcas del eje X donde se cruza un límite "redondo" de la hora local (cada 15 min, cada hora, cada día…). */
function marcasDeTiempo(buckets: Bucket[], ancho: number): { i: number; texto: string }[] {
  if (buckets.length === 0) return []
  const rango = buckets[buckets.length - 1].t - buckets[0].t
  const lugar = Math.max(2, Math.floor(ancho / 72))
  const candidatos = [300, 600, 900, 1800, 3600, 2 * 3600, 3 * 3600, 6 * 3600, 12 * 3600, DIA, 2 * DIA]
  const cada = candidatos.find((c) => rango / c <= lugar) ?? 2 * DIA
  const local = (t: number) => t - new Date(t * 1000).getTimezoneOffset() * 60
  const out: { i: number; texto: string }[] = []
  for (let i = 1; i < buckets.length; i++) {
    const antes = Math.floor(local(buckets[i - 1].t) / cada)
    const ahora = Math.floor(local(buckets[i].t) / cada)
    if (ahora === antes) continue
    const cruzaDia = Math.floor(local(buckets[i - 1].t) / DIA) !== Math.floor(local(buckets[i].t) / DIA)
    out.push({ i, texto: cada >= DIA || (cruzaDia && rango > DIA) ? diaDe(buckets[i].t) : horaDe(ahora * cada - (local(buckets[i].t) - buckets[i].t)) })
  }
  return out
}

/** Columna con las puntas de arriba redondeadas y la base recta (crece desde el eje). */
function columna(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h))
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

export function TimeChart({ buckets, step, series, mode, format, axisFormat = eje, totalLabel, label, height = 190, minTop }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const n = buckets.length
  const conDia = n > 0 && buckets[n - 1].t - buckets[0].t > DIA

  const geo = useMemo(() => {
    const totales = buckets.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0))
    const maximo =
      mode === 'stack' ? Math.max(0, ...totales) : Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)))
    const { tope, ticks } = escala(Math.max(maximo, minTop ?? 0))
    const plotH = height - M.top - M.bottom
    const y = (v: number) => M.top + plotH * (1 - v / tope)

    // Etiquetas al final de cada línea: solo con 2 a 4 series y si no se pisan entre sí.
    let etiquetas: { key: string; texto: string; y: number }[] = []
    if (mode === 'line' && series.length >= 2 && series.length <= 4) {
      etiquetas = series.flatMap((s) => {
        const ultimo = s.values.findLast((v) => v !== null)
        return ultimo == null ? [] : [{ key: s.key, texto: s.label, y: y(ultimo) }]
      })
      const ordenadas = [...etiquetas].sort((a, b) => a.y - b.y)
      const sePisan = ordenadas.some((e, i) => i > 0 && e.y - ordenadas[i - 1].y < 14)
      if (sePisan || etiquetas.length !== series.length) etiquetas = []
    }
    const anchoEtiqueta = etiquetas.length ? Math.min(110, Math.max(...etiquetas.map((e) => e.texto.length)) * 6.4 + 12) : 0
    const right = M.right + anchoEtiqueta
    // El margen izquierdo se ajusta a la marca más larga del eje: nunca se corta un número.
    const left = Math.max(34, Math.max(...ticks.map((v) => axisFormat(v).length)) * 6.1 + 14)
    const plotW = Math.max(0, width - left - right)
    const slot = n > 0 ? plotW / n : 0
    const x = (i: number) => left + (i + 0.5) * slot
    return { totales, ticks, plotH, plotW, slot, x, y, etiquetas, left }
  }, [buckets, series, mode, height, width, n, minTop, axisFormat])

  const { totales, ticks, plotH, plotW, slot, x, y, etiquetas, left } = geo
  const sinDatos = n === 0 || series.every((s) => s.values.every((v) => v === null || v === 0))
  const marcas = useMemo(() => marcasDeTiempo(buckets, plotW), [buckets, plotW])
  const base = M.top + plotH

  const alMover = (e: PointerEvent<SVGRectElement>) => {
    if (slot <= 0) return
    const caja = e.currentTarget.getBoundingClientRect()
    setHover(Math.max(0, Math.min(n - 1, Math.floor((e.clientX - caja.left) / slot))))
  }
  const alTeclear = (e: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return
    const actual = hover ?? n - 1
    const destino =
      e.key === 'ArrowLeft' ? actual - 1 : e.key === 'ArrowRight' ? actual + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (e.key === 'Escape') setHover(null)
    if (destino === null) return
    e.preventDefault()
    setHover(Math.max(0, Math.min(n - 1, destino)))
  }

  const anchoBarra = slot >= 4 ? Math.min(24, slot - 2) : Math.max(1, slot * 0.7)
  const tooltipALaIzquierda = hover !== null && x(hover) > left + plotW * 0.55

  return (
    <div className="chart">
      {series.length >= 2 && (
        <ul className="leyenda">
          {series.map((s) => (
            <li key={s.key}>
              <span className={mode === 'stack' ? 'muestra muestra-bloque' : 'muestra muestra-linea'} style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div
        className="chart-plot"
        ref={ref}
        tabIndex={0}
        role="group"
        aria-label={`${label}. Con las flechas izquierda y derecha se recorren los intervalos.`}
        onKeyDown={alTeclear}
        onFocus={() => setHover((h) => h ?? (n > 0 ? n - 1 : null))}
        onBlur={() => setHover(null)}
        style={{ height }}
      >
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label}>
            {/* Grilla y eje Y: líneas finas y continuas, un paso fuera de la superficie. */}
            {ticks.map((v) => (
              <g key={v}>
                <line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} className={v === 0 ? 'eje-base' : 'grilla-linea'} />
                <text x={left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="eje-texto">
                  {axisFormat(v)}
                </text>
              </g>
            ))}
            {marcas.map((m) => (
              <text key={m.i} x={x(m.i) - slot / 2} y={height - 6} textAnchor="middle" className="eje-texto">
                {m.texto}
              </text>
            ))}

            {mode === 'stack' && hover !== null && (
              <rect x={x(hover) - slot / 2} y={M.top} width={slot} height={plotH} className="banda" />
            )}

            {mode === 'stack' &&
              buckets.map((b, i) => {
                let acumulado = 0
                const arriba = series.findLastIndex((s) => (s.values[i] ?? 0) > 0)
                return (
                  <g key={b.t}>
                    {series.map((s, k) => {
                      const v = s.values[i] ?? 0
                      if (v <= 0) return null
                      const desde = y(acumulado)
                      acumulado += v
                      const hasta = y(acumulado)
                      // 2 px de superficie entre segmentos: es lo que los separa, no un borde.
                      const alto = Math.max(0.75, desde - hasta - (k < arriba && desde - hasta > 4 ? 2 : 0))
                      const xi = x(i) - anchoBarra / 2
                      return k === arriba ? (
                        <path key={s.key} d={columna(xi, desde - alto, anchoBarra, alto, 4)} fill={s.color} />
                      ) : (
                        <rect key={s.key} x={xi} y={desde - alto} width={anchoBarra} height={alto} fill={s.color} />
                      )
                    })}
                  </g>
                )
              })}

            {mode !== 'stack' &&
              series.map((s) => {
                let d = ''
                let area = ''
                let tramo: number[] = []
                const sueltos: number[] = []
                const cerrar = () => {
                  if (tramo.length === 1) sueltos.push(tramo[0])
                  if (tramo.length > 1 && mode === 'area') {
                    area += `M${x(tramo[0])},${base}${tramo.map((i) => `L${x(i)},${y(s.values[i] as number)}`).join('')}L${x(tramo[tramo.length - 1])},${base}Z`
                  }
                  tramo = []
                }
                s.values.forEach((v, i) => {
                  if (v === null) return cerrar()
                  d += `${tramo.length ? 'L' : 'M'}${x(i)},${y(v)}`
                  tramo.push(i)
                })
                cerrar()
                const ultimo = s.values.findLastIndex((v) => v !== null)
                return (
                  <g key={s.key}>
                    {area && <path d={area} fill={s.color} opacity={0.1} />}
                    <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                    {sueltos.map((i) => (
                      <circle key={i} cx={x(i)} cy={y(s.values[i] as number)} r={2} fill={s.color} />
                    ))}
                    {ultimo >= 0 && hover === null && (
                      <circle cx={x(ultimo)} cy={y(s.values[ultimo] as number)} r={4} fill={s.color} className="anillo" />
                    )}
                  </g>
                )
              })}

            {etiquetas.map((e) => (
              <text key={e.key} x={left + plotW + 10} y={e.y} dy="0.32em" className="etiqueta-serie">
                {e.texto}
              </text>
            ))}

            {mode !== 'stack' && hover !== null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={base} className="mira" />
                {series.map((s) => {
                  const v = s.values[hover]
                  return v === null || v === undefined ? null : (
                    <circle key={s.key} cx={x(hover)} cy={y(v)} r={4} fill={s.color} className="anillo" />
                  )
                })}
              </g>
            )}

            {sinDatos && (
              <text x={left + plotW / 2} y={M.top + plotH / 2} textAnchor="middle" className="sin-datos">
                Sin datos en este rango
              </text>
            )}

            {/* La zona sensible es todo el gráfico: se apunta a un momento, no a una línea de 2 px. */}
            <rect x={left} y={M.top} width={plotW} height={plotH} fill="transparent" onPointerMove={alMover} onPointerLeave={() => setHover(null)} />
          </svg>
        )}

        {hover !== null && n > 0 && (
          <div
            className="tooltip"
            style={{ left: x(hover), top: M.top, transform: tooltipALaIzquierda ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}
          >
            <div className="tooltip-hora">{intervalo(buckets[hover].t, step, conDia)}</div>
            {(mode === 'stack' ? [...series].reverse() : series).map((s) => {
              const v = s.values[hover]
              return (
                <div className="tooltip-fila" key={s.key}>
                  <span className="clave" style={{ background: s.color }} />
                  <strong>{v === null || v === undefined ? 'sin dato' : format(v)}</strong>
                  <span>{s.label}</span>
                </div>
              )
            })}
            {mode === 'stack' && totalLabel && series.length > 1 && (
              <div className="tooltip-fila tooltip-total">
                <span className="clave" />
                <strong>{format(totales[hover])}</strong>
                <span>{totalLabel}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export type Tabla = { columnas: string[]; filas: string[][] }

/** La misma información del gráfico como tabla: lo que no depende ni del color ni del mouse. */
export function tablaDeSeries(buckets: Bucket[], step: number, series: ChartSeries[], format: (v: number) => string): Tabla {
  const conDia = buckets.length > 0 && buckets[buckets.length - 1].t - buckets[0].t > DIA
  return {
    columnas: ['Intervalo', ...series.map((s) => s.label)],
    filas: buckets
      .map((b, i) => [intervalo(b.t, step, conDia), ...series.map((s) => (s.values[i] == null ? '—' : format(s.values[i] as number)))])
      .reverse(),
  }
}
