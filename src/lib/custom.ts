import { counts, group, mean, merge, mergeGroups, pick, topN } from './derive.ts'
import type { Bucket, Tags } from './derive.ts'
import type { CatalogEntry, Kind, SeriesResponse } from './types.ts'

/**
 * Qué métricas reconoce el monitor y qué hace con las que no reconoce.
 *
 * Las "conocidas" tienen un lugar fijo en las secciones API, App e Infraestructura. Todo lo
 * demás que exponga un proyecto es una métrica propia: se grafica sola en la sección
 * Proyecto, según su tipo. Así vincular un proyecto nuevo no requiere tocar el monitor.
 */

export const API = ['http.server.requests'] as const

export const APP = [
  'app.devices.active',
  'app.sessions',
  'app.start',
  'app.screen.views',
  'app.screen.time',
  'app.api.requests',
  'app.errors',
  'app.events',
] as const

export const INFRA = [
  'spring.data.repository.invocations',
  'jvm.memory.used',
  'jvm.memory.max',
  'jvm.threads.live',
  'process.cpu.usage',
  'system.cpu.usage',
  'hikaricp.connections.active',
  'hikaricp.connections.idle',
  'hikaricp.connections.pending',
  'hikaricp.connections.max',
  'logback.events',
] as const

export const CONOCIDAS: readonly string[] = [...API, ...APP, ...INFRA]

/** El backend acepta hasta 40 nombres por pedido. */
const NOMBRES_MAX = 40
const SERIES_POR_PANEL = 6

const conSufijo = (nombre: string, sufijo: string): boolean => nombre === sufijo || nombre.endsWith(`.${sufijo}`)

/** Llamadas a servicios externos: `<proyecto>.outbound.requests` (timer con tags host y outcome). */
export const esExternos = (nombre: string): boolean => conSufijo(nombre, 'outbound.requests')

/** Pedidos rechazados por límite: `<proyecto>.ratelimit.rejected` (contador). */
export const esRateLimit = (nombre: string): boolean => conSufijo(nombre, 'ratelimit.rejected')

export const esPropia = (nombre: string): boolean => !CONOCIDAS.includes(nombre) && !esExternos(nombre) && !esRateLimit(nombre)

/** Los nombres a pedir en /telemetry/series: las conocidas más lo que el proyecto declare. */
export function nombresAPedir(catalogo: CatalogEntry[]): string[] {
  const extra = catalogo
    .map((m) => m.name)
    .filter((n) => !CONOCIDAS.includes(n))
    .sort((a, b) => Number(esPropia(a)) - Number(esPropia(b)) || a.localeCompare(b))
  return [...new Set([...CONOCIDAS, ...extra])].slice(0, NOMBRES_MAX)
}

/** Todas las métricas de las que hay noticia: las del catálogo y las que vinieron con series. */
export function nombresPresentes(catalogo: CatalogEntry[], res: SeriesResponse): Set<string> {
  return new Set([...catalogo.map((m) => m.name), ...res.series.map((s) => s.name)])
}

/** "ofertar." si todas las métricas propias empiezan así: es ruido en los títulos. */
export function prefijoComun(nombres: string[]): string {
  if (nombres.length === 0) return ''
  const primero = nombres[0].split('.')[0]
  return nombres.every((n) => n.split('.').length > 1 && n.split('.')[0] === primero) ? `${primero}.` : ''
}

/** "ofertar.tickets.processed" → "Tickets processed". */
export function tituloDe(nombre: string, prefijo = ''): string {
  const resto = (prefijo && nombre.startsWith(prefijo) ? nombre.slice(prefijo.length) : nombre).replace(/[._-]+/g, ' ').trim()
  return resto ? resto[0].toUpperCase() + resto.slice(1) : nombre
}

/** Cómo se llama una serie dentro de su métrica: los valores de sus tags. */
export function etiquetaDe(tags: Tags): string {
  const valores = Object.keys(tags)
    .sort()
    .map((k) => tags[k])
    .filter(Boolean)
  return valores.length ? valores.join(' · ') : 'Total'
}

export type SeriePropia = { clave: string; label: string; values: (number | null)[]; resto?: boolean }

export type PanelPropio = {
  nombre: string
  titulo: string
  kind: Kind
  /**
   * cifra: un gauge sin tags (un número que se lee solo). nivel: un gauge por serie.
   * conteo: eventos por intervalo. tiempo: duración promedio en milisegundos.
   */
  tipo: 'cifra' | 'nivel' | 'conteo' | 'tiempo'
  series: SeriePropia[]
  /** conteo y tiempo: eventos en todo el rango. */
  total: number
}

/**
 * Un panel por cada métrica propia que tenga datos en el rango. Las series salen de los
 * tags; si son muchas quedan las de más eventos y el resto se pliega en "Otros".
 */
export function panelesPropios(res: SeriesResponse, bs: Bucket[]): PanelPropio[] {
  const nombres = [...new Set(res.series.map((s) => s.name))].filter(esPropia).sort()
  const prefijo = prefijoComun(nombres)
  const paneles: PanelPropio[] = []

  for (const nombre of nombres) {
    const series = pick(res, nombre)
    const kind = series[0].kind
    const grupos = group(series, etiquetaDe)
    const titulo = tituloDe(nombre, prefijo)

    if (kind === 'gauge') {
      const claves = [...grupos.keys()].sort()
      const lineas = claves.slice(0, SERIES_POR_PANEL + 2).map((k) => ({ clave: k, label: k, values: mean(grupos.get(k), bs) }))
      paneles.push({ nombre, titulo, kind, tipo: claves.length === 1 && claves[0] === 'Total' ? 'cifra' : 'nivel', series: lineas, total: 0 })
      continue
    }

    const { top, resto } = topN(grupos, SERIES_POR_PANEL)
    const valores = (m: ReturnType<typeof merge> | undefined) => (kind === 'timer' ? mean(m, bs) : counts(m, bs))
    const lista: SeriePropia[] = top.map((k) => ({ clave: k, label: k, values: valores(grupos.get(k)) }))
    if (resto.length) lista.push({ clave: 'otros', label: `Otros (${resto.length})`, values: valores(mergeGroups(grupos, resto)), resto: true })
    let total = 0
    for (const s of series) for (const p of s.points) total += p.count
    paneles.push({ nombre, titulo, kind, tipo: kind === 'timer' ? 'tiempo' : 'conteo', series: lista, total })
  }

  // Primero los números sueltos, después los gráficos.
  return paneles.sort((a, b) => Number(b.tipo === 'cifra') - Number(a.tipo === 'cifra'))
}
