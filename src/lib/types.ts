/** Lo que devuelve el backend en /telemetry/**. Los tiempos son epoch en segundos. */

export type Kind = 'timer' | 'counter' | 'gauge'

/**
 * Un intervalo de `step` segundos que empieza en `t`.
 * timer: `count` eventos, `sum` y `max` en milisegundos. counter: `count` eventos.
 * gauge: `sum / count` es el promedio del intervalo y `max` el pico.
 */
export type Point = {
  t: number
  count: number
  sum: number
  max: number
  p50?: number
  p95?: number
  p99?: number
}

export type Series = {
  name: string
  kind: Kind
  tags: Record<string, string>
  points: Point[]
}

export type SeriesResponse = {
  from: number
  to: number
  step: number
  series: Series[]
}

export type BackendStatus = {
  serverTime: number
  uptimeSeconds: number
  lastSampleTs: number | null
  retentionDays: number
  enabled: boolean
}

export type AppError = {
  id: number
  ts: number
  kind: string
  message: string
  stack: string | null
  screen: string | null
  platform: string
  appVersion: string | null
  osVersion: string | null
  fatal: boolean
}

/** Todo lo que el tablero necesita para dibujarse. */
export type Snapshot = {
  series: SeriesResponse
  status: BackendStatus
  errors: AppError[]
  /** Cuándo se pidió (epoch en segundos, reloj del navegador). */
  fetchedAt: number
}

export type Range = {
  id: string
  label: string
  /** Texto para frases: "en la última hora". */
  phrase: string
  seconds: number
  step: number
}
