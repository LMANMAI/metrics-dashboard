import { useCallback, useEffect, useRef, useState } from 'react'
import { cargar } from './api.ts'
import { REFRESCO_MS } from './config.ts'
import type { Fuente, Range, Snapshot } from './types.ts'

export type Metricas = {
  /** Lo último que se pudo traer; se conserva mientras llega lo nuevo y si un refresco falla. */
  datos: Snapshot | null
  /** El rango al que corresponden `datos` (puede ir un paso atrás del elegido mientras carga). */
  rangoDeDatos: Range | null
  error: Error | null
  cargando: boolean
  actualizar: () => void
}

/**
 * Trae los datos del rango elegido y los refresca solos. Mientras llega lo nuevo se sigue
 * mostrando lo anterior (atenuado): sin esqueletos ni saltos de diseño.
 */
export function useMetrics(rango: Range, fuente: Fuente): Metricas {
  const [datos, setDatos] = useState<Snapshot | null>(null)
  const [rangoDeDatos, setRangoDeDatos] = useState<Range | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [cargando, setCargando] = useState(true)
  const [pedido, setPedido] = useState(0)
  const enCurso = useRef<AbortController | null>(null)

  const actualizar = useCallback(() => setPedido((n) => n + 1), [])

  useEffect(() => {
    let vigente = true

    const traer = async () => {
      enCurso.current?.abort()
      const control = new AbortController()
      enCurso.current = control
      setCargando(true)
      try {
        const snapshot = await cargar(rango, fuente, control.signal)
        if (!vigente || control.signal.aborted) return
        setDatos(snapshot)
        setRangoDeDatos(rango)
        setError(null)
      } catch (e) {
        if (!vigente || control.signal.aborted) return
        setError(e instanceof Error ? e : new Error(String(e)))
      } finally {
        if (vigente && enCurso.current === control) setCargando(false)
      }
    }

    void traer()
    // Con la pestaña oculta no tiene sentido consultar; al volver se actualiza enseguida.
    const reloj = setInterval(() => {
      if (document.visibilityState === 'visible') void traer()
    }, REFRESCO_MS)
    const alVolver = () => {
      if (document.visibilityState === 'visible') void traer()
    }
    document.addEventListener('visibilitychange', alVolver)

    return () => {
      vigente = false
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', alVolver)
      enCurso.current?.abort()
    }
  }, [rango, fuente, pedido])

  return { datos, rangoDeDatos, error, cargando, actualizar }
}
