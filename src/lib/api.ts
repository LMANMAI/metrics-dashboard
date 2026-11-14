import { nombresAPedir } from './custom.ts'
import { demoSnapshot } from './demo.ts'
import { ErrorApi, api } from './session.ts'
import type { AppError, BackendStatus, CatalogEntry, Fuente, Range, SeriesResponse, Snapshot } from './types.ts'

/** El backend del proyecto no respondió, respondió con error, o no cumple el contrato. */
export class BackendError extends Error {
  readonly detalle: string
  constructor(mensaje: string, detalle: string) {
    super(mensaje)
    this.name = 'BackendError'
    this.detalle = detalle
  }
}

const AYUDA: Record<string, string> = {
  proyecto_inalcanzable: 'Revisá que el backend esté corriendo y que la URL del proyecto sea la correcta (Ajustes → Proyectos).',
  proyecto_lento: 'El backend tardó más de 15 segundos. Puede estar caído o muy cargado.',
  proyecto_clave: 'Revisá la clave de lectura del proyecto en Ajustes → Proyectos: tiene que ser la misma que espera su backend.',
  proyecto_sin_endpoint: 'Ese backend todavía no expone los endpoints del contrato (docs/CONTRATO.md), o la URL apunta a otro lado.',
  proyecto_no_json: 'Revisá la URL del proyecto en Ajustes → Proyectos.',
  proyecto_error: 'Mirá el log del backend del proyecto para ver qué falló.',
  no_existe: 'Puede que otra persona lo haya quitado. Elegí otro proyecto.',
  sin_conexion: 'Revisá tu conexión y que el monitor esté corriendo.',
}

function comoBackendError(e: unknown): unknown {
  if (!(e instanceof ErrorApi) || e.status === 401) return e
  return new BackendError(e.message, AYUDA[e.codigo] ?? 'Probá de nuevo en un momento.')
}

/**
 * Trae todo lo que muestra el tablero para un rango. Primero el estado y el catálogo: del
 * estado sale el reloj del servidor (si el de esta máquina está corrido, los gráficos no se
 * desplazan) y del catálogo, qué métricas propias tiene el proyecto.
 */
export async function cargar(rango: Range, fuente: Fuente, signal: AbortSignal): Promise<Snapshot> {
  if (fuente.tipo === 'demo') return demoSnapshot(rango, Math.floor(Date.now() / 1000))

  const base = `/projects/${encodeURIComponent(fuente.id)}/telemetry`
  try {
    const [status, catalog] = await Promise.all([
      api<BackendStatus>('GET', `${base}/status`, undefined, signal),
      api<CatalogEntry[]>('GET', `${base}/metrics`, undefined, signal),
    ])
    const hasta = status.serverTime
    const desde = hasta - rango.seconds
    const nombres = nombresAPedir(catalog)
      .map((n) => `name=${encodeURIComponent(n)}`)
      .join('&')
    // Los errores de la app son opcionales en el contrato: a un proyecto sin app ni se le piden.
    const tieneApp = catalog.some((m) => m.name.startsWith('app.'))
    const [series, errors] = await Promise.all([
      api<SeriesResponse>('GET', `${base}/series?${nombres}&from=${desde}&to=${hasta}&step=${rango.step}`, undefined, signal),
      tieneApp
        ? api<AppError[]>('GET', `${base}/errors?from=${desde}&limit=50`, undefined, signal).catch((e: unknown) => {
            if (e instanceof ErrorApi && e.codigo === 'proyecto_sin_endpoint') return []
            throw e
          })
        : Promise.resolve([]),
    ])
    return { series, catalog, status, errors, fetchedAt: hasta }
  } catch (e) {
    throw comoBackendError(e)
  }
}
