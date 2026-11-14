import { describe, expect, it } from 'vitest'
import { CONOCIDAS, esExternos, esPropia, esRateLimit, etiquetaDe, nombresAPedir, panelesPropios, prefijoComun, tituloDe } from './custom.ts'
import type { Bucket } from './derive.ts'
import type { Kind, Series, SeriesResponse } from './types.ts'

const serie = (name: string, kind: Kind, tags: Record<string, string>, puntos: [t: number, count: number, sum: number][]): Series => ({
  name,
  kind,
  tags,
  points: puntos.map(([t, count, sum]) => ({ t, count, sum, max: sum })),
})

const bs: Bucket[] = [
  { t: 0, minutes: 1 },
  { t: 60, minutes: 1 },
]
const res = (series: Series[]): SeriesResponse => ({ from: 0, to: 120, step: 60, series })

describe('qué métricas son propias de un proyecto', () => {
  it('las conocidas y las de convención tienen su lugar; el resto es propio', () => {
    expect(esPropia('http.server.requests')).toBe(false)
    expect(esPropia('app.events')).toBe(false)
    expect(esExternos('tienda.outbound.requests')).toBe(true)
    expect(esExternos('outbound.requests')).toBe(true)
    expect(esExternos('tienda.inbound.requests')).toBe(false)
    expect(esRateLimit('tienda.ratelimit.rejected')).toBe(true)
    expect(esPropia('tienda.outbound.requests')).toBe(false)
    expect(esPropia('tienda.pedidos.creados')).toBe(true)
    expect(esPropia('app.carrito.abandonado')).toBe(true)
  })

  it('pide las conocidas más lo que declare el catálogo, sin pasar el tope del backend', () => {
    const catalogo = [
      { name: 'tienda.pedidos.creados', kind: 'counter' as const, lastTs: 1 },
      { name: 'tienda.outbound.requests', kind: 'timer' as const, lastTs: 1 },
      { name: 'http.server.requests', kind: 'timer' as const, lastTs: 1 },
    ]
    const nombres = nombresAPedir(catalogo)
    expect(nombres.slice(0, CONOCIDAS.length)).toEqual(CONOCIDAS)
    expect(nombres.slice(CONOCIDAS.length)).toEqual(['tienda.outbound.requests', 'tienda.pedidos.creados'])

    const muchas = Array.from({ length: 60 }, (_, i) => ({ name: `tienda.metrica${i}`, kind: 'counter' as const, lastTs: 1 }))
    expect(nombresAPedir(muchas)).toHaveLength(40)
    expect(nombresAPedir([])).toEqual(CONOCIDAS)
  })
})

describe('títulos', () => {
  it('saca el prefijo del proyecto solo si lo comparten todas', () => {
    expect(prefijoComun(['tienda.pedidos.creados', 'tienda.stock'])).toBe('tienda.')
    expect(prefijoComun(['tienda.pedidos', 'pagos.rechazados'])).toBe('')
    expect(prefijoComun(['pedidos'])).toBe('')
    expect(tituloDe('tienda.pedidos_creados', 'tienda.')).toBe('Pedidos creados')
    expect(tituloDe('tienda.sepa.sync', 'tienda.')).toBe('Sepa sync')
    expect(tituloDe('pedidos')).toBe('Pedidos')
  })

  it('una serie se llama por los valores de sus tags', () => {
    expect(etiquetaDe({})).toBe('Total')
    expect(etiquetaDe({ status: 'ok' })).toBe('ok')
    expect(etiquetaDe({ zona: 'sur', canal: 'web' })).toBe('web · sur')
  })
})

describe('un panel por métrica propia', () => {
  it('elige la forma según el tipo de métrica', () => {
    const paneles = panelesPropios(
      res([
        serie('http.server.requests', 'timer', { uri: '/x' }, [[0, 5, 500]]),
        serie('tienda.outbound.requests', 'timer', { host: 'a' }, [[0, 1, 10]]),
        serie('tienda.pedidos', 'counter', { estado: 'ok' }, [[0, 3, 3], [60, 1, 1]]),
        serie('tienda.pedidos', 'counter', { estado: 'error' }, [[60, 2, 2]]),
        serie('tienda.usuarios.total', 'gauge', {}, [[0, 1, 40], [60, 1, 42]]),
        serie('tienda.cola', 'gauge', { nombre: 'mails' }, [[0, 1, 7]]),
        serie('tienda.sync', 'timer', {}, [[0, 2, 300]]),
      ]),
      bs,
    )
    expect(paneles.map((p) => [p.nombre, p.tipo, p.titulo])).toEqual([
      ['tienda.usuarios.total', 'cifra', 'Usuarios total'],
      ['tienda.cola', 'nivel', 'Cola'],
      ['tienda.pedidos', 'conteo', 'Pedidos'],
      ['tienda.sync', 'tiempo', 'Sync'],
    ])
    const pedidos = paneles[2]
    expect(pedidos.total).toBe(6)
    expect(pedidos.series).toEqual([
      { clave: 'ok', label: 'ok', values: [3, 1] },
      { clave: 'error', label: 'error', values: [0, 2] },
    ])
    expect(paneles[0].series[0].values).toEqual([40, 42])
    expect(paneles[3].series[0].values).toEqual([150, null])
  })

  it('pliega en "Otros" las series que no entran', () => {
    const series = Array.from({ length: 9 }, (_, i) => serie('tienda.eventos', 'counter', { tipo: `t${i}` }, [[0, 10 - i, 10 - i]]))
    const [panel] = panelesPropios(res(series), bs)
    expect(panel.series).toHaveLength(7)
    expect(panel.series[6]).toMatchObject({ label: 'Otros (3)', resto: true, values: [9, 0] })
  })

  it('sin métricas propias no hay paneles', () => {
    expect(panelesPropios(res([serie('http.server.requests', 'timer', {}, [[0, 1, 1]])]), bs)).toEqual([])
  })
})
