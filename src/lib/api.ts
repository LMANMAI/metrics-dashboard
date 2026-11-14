import { API_URL, METRICAS } from './config.ts'
import { demoSnapshot } from './demo.ts'
import type { AppError, BackendStatus, Range, SeriesResponse, Snapshot } from './types.ts'

/** El backend no respondió, respondió con error, o no es el backend esperado. */
export class BackendError extends Error {
  readonly detalle: string
  constructor(mensaje: string, detalle: string) {
    super(mensaje)
    this.name = 'BackendError'
    this.detalle = detalle
  }
}

async function get<T>(ruta: string, signal: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${ruta}`, { signal, headers: { Accept: 'application/json' } })
  } catch (e) {
    if (signal.aborted) throw e
    throw new BackendError(
      'No se pudo conectar con el backend',
      'Revisá que esté corriendo y que la URL sea la correcta. Si el tablero está publicado en otro dominio, ' +
        'ese dominio tiene que estar permitido en METRICAS_CORS_ALLOWED_ORIGINS.',
    )
  }
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    throw new BackendError(
      `El backend respondió ${res.status} en ${ruta}`,
      'Esa versión del backend todavía no tiene los endpoints de métricas (/telemetry/**). Hay que desplegar la rama con las métricas.',
    )
  }
  if (!res.ok) {
    throw new BackendError(`El backend respondió ${res.status} en ${ruta}`, 'Mirá el log del backend para ver qué falló.')
  }
  try {
    return (await res.json()) as T
  } catch {
    throw new BackendError(
      `La respuesta de ${ruta} no es JSON`,
      'Algo distinto del backend de OfertAR está respondiendo en esa URL.',
    )
  }
}

/**
 * Trae todo lo que muestra el tablero para un rango. Primero el estado, para usar el reloj
 * del servidor: si el de esta máquina está corrido, los gráficos no se desplazan.
 */
export async function cargar(rango: Range, demo: boolean, signal: AbortSignal): Promise<Snapshot> {
  if (demo) return demoSnapshot(rango, Math.floor(Date.now() / 1000))

  const status = await get<BackendStatus>('/telemetry/status', signal)
  const hasta = status.serverTime
  const desde = hasta - rango.seconds
  const nombres = METRICAS.map((n) => `name=${encodeURIComponent(n)}`).join('&')
  const [series, errors] = await Promise.all([
    get<SeriesResponse>(`/telemetry/series?${nombres}&from=${desde}&to=${hasta}&step=${rango.step}`, signal),
    get<AppError[]>(`/telemetry/errors?from=${desde}&limit=50`, signal),
  ])
  return { series, status, errors, fetchedAt: hasta }
}
