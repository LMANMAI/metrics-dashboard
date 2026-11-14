/** Pedidos a la API del propio monitor (/api): sesión, proyectos y cuentas. */

export class ErrorApi extends Error {
  readonly status: number
  readonly codigo: string
  constructor(status: number, codigo: string, mensaje: string) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.status = status
    this.codigo = codigo
  }
}

let alVencer: (() => void) | null = null

/** A quién avisarle cuando la API responde que ya no hay sesión (venció o cambió la contraseña). */
export function alVencerSesion(aviso: (() => void) | null): void {
  alVencer = aviso
}

export async function api<T>(metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', ruta: string, cuerpo?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${ruta}`, {
      method: metodo,
      signal,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new ErrorApi(0, 'sin_conexion', 'No se pudo conectar con el servidor del monitor.')
  }

  if (res.status === 204) return undefined as T

  let datos: unknown = null
  try {
    datos = await res.json()
  } catch {
    // sin cuerpo JSON: se informa abajo con el código de estado
  }
  if (res.ok) return datos as T

  const detalle = datos as { error?: string; message?: string } | null
  const error = new ErrorApi(res.status, detalle?.error ?? 'error', detalle?.message ?? `El servidor del monitor respondió ${res.status}.`)
  // Un 401 al intentar entrar es "contraseña incorrecta", no una sesión vencida.
  if (res.status === 401 && ruta !== '/auth/login') alVencer?.()
  throw error
}

export const mensajeDe = (e: unknown): string => (e instanceof Error ? e.message : 'Ocurrió un error inesperado.')
