import type { Range } from './types.ts'

/** Arrancar con datos de ejemplo, sin iniciar sesión: VITE_DEMO=true o ?demo en la URL. */
export const DEMO_AL_INICIO: boolean =
  import.meta.env.VITE_DEMO === 'true' ||
  (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo'))

/** Cada cuánto se vuelve a consultar. El backend guarda una muestra por minuto. */
export const REFRESCO_MS = 30_000

/**
 * Rangos del selector. El paso se elige para que cada gráfico tenga entre 15 y 84
 * intervalos: suficientes para ver la forma, pocos para que cada barra se distinga.
 */
export const RANGES: Range[] = [
  { id: '15m', label: '15 min', phrase: 'los últimos 15 minutos', seconds: 15 * 60, step: 60 },
  { id: '1h', label: '1 hora', phrase: 'la última hora', seconds: 60 * 60, step: 60 },
  { id: '6h', label: '6 horas', phrase: 'las últimas 6 horas', seconds: 6 * 3600, step: 300 },
  { id: '24h', label: '24 horas', phrase: 'las últimas 24 horas', seconds: 24 * 3600, step: 1200 },
  { id: '7d', label: '7 días', phrase: 'los últimos 7 días', seconds: 7 * 86400, step: 7200 },
]

export const RANGO_INICIAL = '1h'
