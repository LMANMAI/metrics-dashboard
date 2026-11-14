import { describe, expect, it } from 'vitest'
import { demoSnapshot } from './demo.ts'
import { RANGES } from './config.ts'
import {
  buckets,
  claseHttp,
  counts,
  escala,
  field,
  filasDeTiempos,
  group,
  mean,
  merge,
  mergeGroups,
  pick,
  rate,
  sumar,
  topN,
  totalCount,
} from './derive.ts'
import type { Series, SeriesResponse } from './types.ts'

const timer = (tags: Record<string, string>, points: Series['points']): Series => ({ name: 'http.server.requests', kind: 'timer', tags, points })

const res: SeriesResponse = {
  from: 600,
  to: 1000,
  step: 120,
  series: [
    timer({ method: 'GET', uri: '/offers', status: '200' }, [
      { t: 600, count: 10, sum: 1000, max: 300, p50: 80, p95: 200, p99: 280 },
      { t: 720, count: 30, sum: 2400, max: 250, p50: 70, p95: 150, p99: 240 },
    ]),
    timer({ method: 'GET', uri: '/offers', status: '500' }, [{ t: 720, count: 10, sum: 5000, max: 900, p50: 500, p95: 800, p99: 900 }]),
    timer({ method: 'POST', uri: '/auth/login', status: '401' }, [{ t: 600, count: 2, sum: 400, max: 250, p50: 190, p95: 240, p99: 250 }]),
    { name: 'jvm.threads.live', kind: 'gauge', tags: {}, points: [{ t: 600, count: 2, sum: 80, max: 44 }] },
  ],
}

describe('buckets', () => {
  it('cubre el rango y marca el último intervalo como parcial', () => {
    // ahora = 965 → el último minuto guardado termina en 960
    expect(buckets(res, 965)).toEqual([
      { t: 600, minutes: 2 },
      { t: 720, minutes: 2 },
      { t: 840, minutes: 2 },
    ])
    expect(buckets(res, 905).at(-1)).toEqual({ t: 840, minutes: 1 })
  })

  it('no inventa un intervalo que todavía no tiene ninguna muestra', () => {
    expect(buckets(res, 845).map((b) => b.t)).toEqual([600, 720])
  })
})

describe('merge y group', () => {
  const http = pick(res, 'http.server.requests')

  it('suma conteos, se queda con el peor p95 y pondera el p50', () => {
    const todo = merge(http)
    expect(totalCount(todo)).toBe(52)
    const p = todo.get(720)!
    expect(p.count).toBe(40)
    expect(p.sum).toBe(7400)
    expect(p.max).toBe(900)
    expect(p.p95).toBe(800)
    expect(p.p50).toBeCloseTo((70 * 30 + 500 * 10) / 40)
  })

  it('no toca los puntos originales', () => {
    merge(http)
    expect(http[0].points[1].count).toBe(30)
  })

  it('agrupa por una clave de los tags', () => {
    const clases = group(http, (t) => claseHttp(t.status))
    expect([...clases.keys()].sort()).toEqual(['4xx', '5xx', 'ok'])
    expect(totalCount(clases.get('ok'))).toBe(40)
    expect(totalCount(clases.get('5xx'))).toBe(10)
  })
})

describe('series alineadas a los intervalos', () => {
  const bs = buckets(res, 905) // 600 (2 min), 720 (2 min), 840 (1 min)
  const todo = merge(pick(res, 'http.server.requests'))

  it('rate divide por los minutos cubiertos y rellena con cero', () => {
    expect(rate(todo, bs)).toEqual([6, 20, 0])
    expect(counts(todo, bs)).toEqual([12, 40, 0])
  })

  it('mean y field dejan huecos donde no hay datos', () => {
    expect(mean(todo, bs)).toEqual([1400 / 12, 185, null])
    expect(field(todo, bs, 'p95')).toEqual([240, 800, null])
    expect(mean(merge(pick(res, 'jvm.threads.live')), bs)).toEqual([40, null, null])
  })

  it('sumar junta series alineadas sin perder los huecos', () => {
    expect(sumar([[1, null, null], [2, 3, null]])).toEqual([3, 3, null])
  })
})

describe('tablas y plegado', () => {
  const http = pick(res, 'http.server.requests')

  it('arma una fila por endpoint con errores y tiempos de todo el rango', () => {
    const filas = filasDeTiempos(
      http,
      (t) => `${t.method} ${t.uri}`,
      (t) => (claseHttp(t.status) === '5xx' ? 'error' : claseHttp(t.status) === '4xx' ? 'aviso' : 'ok'),
    )
    expect(filas.map((f) => f.clave)).toEqual(['GET /offers', 'POST /auth/login'])
    expect(filas[0]).toMatchObject({ cantidad: 50, errores: 10, avisos: 0, promedio: 168, p95: 800, max: 900 })
    expect(filas[1]).toMatchObject({ cantidad: 2, errores: 0, avisos: 2 })
  })

  it('pliega la cola en un solo grupo', () => {
    const porUri = group(http, (t) => t.uri)
    const { top, resto } = topN(porUri, 1)
    expect(top).toEqual(['/offers'])
    expect(resto).toEqual(['/auth/login'])
    expect(totalCount(mergeGroups(porUri, resto))).toBe(2)
  })
})

describe('escala', () => {
  it('elige un techo redondo que contiene al máximo', () => {
    expect(escala(87)).toEqual({ tope: 100, ticks: [0, 25, 50, 75, 100] })
    expect(escala(0.13).tope).toBeCloseTo(0.15)
    expect(escala(0)).toEqual({ tope: 1, ticks: [0, 1] })
    expect(escala(1000).ticks.at(-1)).toBe(1000)
  })
})

describe('datos de ejemplo', () => {
  it('tienen la misma forma que el backend y son estables para un mismo instante', () => {
    const ahora = 1_794_000_000
    for (const rango of RANGES) {
      const a = demoSnapshot(rango, ahora)
      const b = demoSnapshot(rango, ahora)
      expect(a).toEqual(b)
      const bs = buckets(a.series, a.fetchedAt)
      expect(bs.length).toBeGreaterThanOrEqual(14)
      expect(bs.length).toBeLessThanOrEqual(86)
      for (const s of a.series.series) {
        expect(s.points.length).toBeGreaterThan(0)
        for (const p of s.points) {
          expect(p.count).toBeGreaterThan(0)
          expect((p.t - a.series.from) % rango.step).toBe(0)
        }
      }
      expect(totalCount(merge(pick(a.series, 'http.server.requests')))).toBeGreaterThan(0)
    }
  })
})
