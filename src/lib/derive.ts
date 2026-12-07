import type { Point, Series, SeriesResponse } from './types.ts'

/**
 * Transformaciones puras entre lo que devuelve el backend (series por tags, un punto por
 * intervalo con datos) y lo que dibuja un gráfico (un valor por intervalo, alineado).
 */

export type Tags = Record<string, string>

/** Un intervalo del gráfico y cuántos minutos de él ya tienen muestra guardada. */
export type Bucket = { t: number; minutes: number }

/** Puntos de una o más series combinados, por inicio de intervalo. */
export type Merged = Map<number, Point>

/** El backend guarda cada minuto unos segundos después de que termina. */
const DEMORA_MUESTRA = 5

/**
 * Los intervalos entre `from` y `to`. El último suele estar a medio llenar: por eso cada uno
 * dice cuántos minutos cubre, y los conteos se muestran por minuto y no en bruto (si no, el
 * borde derecho de cada gráfico caería siempre).
 */
export function buckets(res: SeriesResponse, ahora: number): Bucket[] {
  const ultimoMinuto = Math.floor((ahora - DEMORA_MUESTRA) / 60) * 60
  const fin = Math.min(res.to, ultimoMinuto)
  const out: Bucket[] = []
  for (let t = res.from; t < fin; t += res.step) {
    out.push({ t, minutes: (Math.min(t + res.step, fin) - t) / 60 })
  }
  return out
}

export function pick(res: SeriesResponse, name: string, filtro?: (tags: Tags) => boolean): Series[] {
  return res.series.filter((s) => s.name === name && (!filtro || filtro(s.tags)))
}

/**
 * Combina series en una. Los conteos y las sumas se suman; del máximo, p95 y p99 queda el
 * peor (los percentiles no se pueden promediar entre series); el p50 se promedia ponderado
 * por la cantidad de eventos.
 */
export function merge(series: Series[]): Merged {
  const out: Merged = new Map()
  const pesoP50 = new Map<number, number>()
  for (const s of series) {
    for (const p of s.points) {
      const a = out.get(p.t)
      if (!a) {
        out.set(p.t, { ...p })
        if (p.p50 !== undefined) pesoP50.set(p.t, p.count)
        continue
      }
      if (p.p50 !== undefined) {
        const peso = pesoP50.get(p.t) ?? 0
        a.p50 = peso + p.count > 0 ? ((a.p50 ?? 0) * peso + p.p50 * p.count) / (peso + p.count) : p.p50
        pesoP50.set(p.t, peso + p.count)
      }
      a.count += p.count
      a.sum += p.sum
      a.max = Math.max(a.max, p.max)
      if (p.p95 !== undefined) a.p95 = Math.max(a.p95 ?? 0, p.p95)
      if (p.p99 !== undefined) a.p99 = Math.max(a.p99 ?? 0, p.p99)
    }
  }
  return out
}

/** Agrupa series por una clave sacada de sus tags (null = la serie no entra) y combina cada grupo. */
export function group(series: Series[], clave: (tags: Tags) => string | null): Map<string, Merged> {
  const grupos = new Map<string, Series[]>()
  for (const s of series) {
    const k = clave(s.tags)
    if (k === null) continue
    const lista = grupos.get(k)
    if (lista) lista.push(s)
    else grupos.set(k, [s])
  }
  const out = new Map<string, Merged>()
  for (const [k, lista] of grupos) out.set(k, merge(lista))
  return out
}

/** Eventos por minuto en cada intervalo; sin datos es 0 (un contador sin actividad no deja fila). */
export function rate(m: Merged | undefined, bs: Bucket[]): number[] {
  return bs.map((b) => (b.minutes > 0 ? (m?.get(b.t)?.count ?? 0) / b.minutes : 0))
}

/** Eventos en cada intervalo, en bruto. */
export function counts(m: Merged | undefined, bs: Bucket[]): number[] {
  return bs.map((b) => m?.get(b.t)?.count ?? 0)
}

/** Promedio en cada intervalo (duración media de un timer, valor medio de un gauge); sin datos es un hueco. */
export function mean(m: Merged | undefined, bs: Bucket[]): (number | null)[] {
  return bs.map((b) => {
    const p = m?.get(b.t)
    return p && p.count > 0 ? p.sum / p.count : null
  })
}

export function field(m: Merged | undefined, bs: Bucket[], campo: 'max' | 'p50' | 'p95' | 'p99'): (number | null)[] {
  return bs.map((b) => m?.get(b.t)?.[campo] ?? null)
}

export function totalCount(m: Merged | undefined): number {
  let n = 0
  if (m) for (const p of m.values()) n += p.count
  return n
}

export function totalSum(m: Merged | undefined): number {
  let n = 0
  if (m) for (const p of m.values()) n += p.sum
  return n
}

/** Promedio de todo el rango (exacto: suma total sobre cantidad total). */
export function overallMean(m: Merged | undefined): number | null {
  const n = totalCount(m)
  return n > 0 ? totalSum(m) / n : null
}

/** El valor más alto de un campo en todo el rango. */
export function worst(m: Merged | undefined, campo: 'max' | 'p95' | 'p99'): number | null {
  let peor: number | null = null
  if (m) {
    for (const p of m.values()) {
      const v = p[campo]
      if (v !== undefined && (peor === null || v > peor)) peor = v
    }
  }
  return peor
}

export function last(valores: (number | null)[]): number | null {
  for (let i = valores.length - 1; i >= 0; i--) {
    const v = valores[i]
    if (v !== null) return v
  }
  return null
}

export function first(valores: (number | null)[]): number | null {
  for (const v of valores) if (v !== null) return v
  return null
}

/** 200/302 → "ok", 404 → "4xx", 502 → "5xx". */
export function claseHttp(status: string | undefined): 'ok' | '4xx' | '5xx' {
  const n = Number(status)
  if (n >= 500) return '5xx'
  if (n >= 400) return '4xx'
  return 'ok'
}

export type FilaTiempos = {
  clave: string
  cantidad: number
  errores: number
  avisos: number
  promedio: number | null
  p95: number | null
  max: number | null
}

/**
 * Una fila por clave (endpoint, host, repositorio) con el resumen de todo el rango.
 * `nivel` clasifica cada serie: "error" suma a errores, "aviso" a avisos.
 */
export function filasDeTiempos(
  series: Series[],
  clave: (tags: Tags) => string | null,
  nivel: (tags: Tags) => 'ok' | 'aviso' | 'error',
): FilaTiempos[] {
  const filas = new Map<string, FilaTiempos & { suma: number }>()
  for (const s of series) {
    const k = clave(s.tags)
    if (k === null) continue
    let f = filas.get(k)
    if (!f) {
      f = { clave: k, cantidad: 0, errores: 0, avisos: 0, promedio: null, p95: null, max: null, suma: 0 }
      filas.set(k, f)
    }
    const n = nivel(s.tags)
    for (const p of s.points) {
      f.cantidad += p.count
      f.suma += p.sum
      if (n === 'error') f.errores += p.count
      if (n === 'aviso') f.avisos += p.count
      if (p.p95 !== undefined) f.p95 = Math.max(f.p95 ?? 0, p.p95)
      f.max = Math.max(f.max ?? 0, p.max)
    }
  }
  return [...filas.values()]
    .map(({ suma, ...f }) => ({ ...f, promedio: f.cantidad > 0 ? suma / f.cantidad : null }))
    .sort((a, b) => b.cantidad - a.cantidad)
}

/** Las `n` claves con más eventos; el resto se pliega en "Otros" (nunca se inventan colores). */
export function topN(grupos: Map<string, Merged>, n: number): { top: string[]; resto: string[] } {
  const orden = [...grupos.keys()].sort((a, b) => totalCount(grupos.get(b)) - totalCount(grupos.get(a)))
  return { top: orden.slice(0, n), resto: orden.slice(n) }
}

/** Combina varios grupos ya combinados (para armar "Otros"). */
export function mergeGroups(grupos: Map<string, Merged>, claves: string[]): Merged {
  const series: Series[] = claves.map((k) => ({
    name: k,
    kind: 'counter',
    tags: {},
    points: [...(grupos.get(k)?.values() ?? [])],
  }))
  return merge(series)
}

/** Techo "redondo" para un eje y sus marcas: 0, 50, 100, 150… */
export function escala(maximo: number, marcas = 4): { tope: number; ticks: number[] } {
  if (!(maximo > 0)) return { tope: 1, ticks: [0, 1] }
  const bruto = maximo / marcas
  const potencia = 10 ** Math.floor(Math.log10(bruto))
  const fraccion = bruto / potencia
  const paso = (fraccion <= 1 ? 1 : fraccion <= 2 ? 2 : fraccion <= 2.5 ? 2.5 : fraccion <= 5 ? 5 : 10) * potencia
  const tope = Math.ceil(maximo / paso - 1e-9) * paso
  const ticks: number[] = []
  for (let v = 0; v <= tope + paso / 2; v += paso) ticks.push(Number(v.toPrecision(12)))
  return { tope, ticks }
}

/** Suma varias series ya alineadas, intervalo a intervalo (null solo si ninguna tiene dato). */
export function sumar(listas: (number | null)[][]): (number | null)[] {
  const largo = Math.max(0, ...listas.map((l) => l.length))
  return Array.from({ length: largo }, (_, i) => {
    let suma: number | null = null
    for (const l of listas) {
      const v = l[i]
      if (v !== null && v !== undefined) suma = (suma ?? 0) + v
    }
    return suma
  })
}

/** Minutos con muestra en todo el rango (para pasar de un total a "por minuto"). */
export function minutosCubiertos(bs: Bucket[]): number {
  return bs.reduce((a, b) => a + b.minutes, 0)
}

/** Cómo cuenta un pedido HTTP en una tabla: 5xx es error, 4xx es aviso. */
export function nivelHttp(status: string | undefined): 'ok' | 'aviso' | 'error' {
  const clase = claseHttp(status)
  return clase === '5xx' ? 'error' : clase === '4xx' ? 'aviso' : 'ok'
}
