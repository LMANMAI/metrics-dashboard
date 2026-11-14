import type { Bucket } from './derive.ts'
import type { AppError, BackendStatus, Range, SeriesResponse } from './types.ts'

/** Lo que recibe cada sección del tablero: los datos del rango y sus intervalos ya calculados. */
export type Vista = {
  res: SeriesResponse
  bs: Bucket[]
  step: number
  rango: Range
  errores: AppError[]
  status: BackendStatus
  /** Epoch en segundos, según el reloj del backend. */
  ahora: number
}
