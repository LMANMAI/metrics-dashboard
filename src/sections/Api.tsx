import { useMemo } from 'react'
import { Panel, TablaDeDatos } from '../components/Panel.tsx'
import { TimeChart, tablaDeSeries } from '../components/TimeChart.tsx'
import type { ChartSeries } from '../components/TimeChart.tsx'
import { claseHttp, field, filasDeTiempos, group, merge, pick, rate } from '../lib/derive.ts'
import { ms, msEje, num, pct } from '../lib/format.ts'
import { ESTADO, ORDINAL, SERIE } from '../lib/palette.ts'
import type { Vista } from '../lib/view.ts'

const porMinuto = (v: number) => `${num(v)} por min`

/** Los pedidos que no llegaron a ningún controller (sin token, ruta inexistente, rate limit). */
export function nombreDeEndpoint(method: string | undefined, uri: string | undefined): string {
  if (!uri || uri === 'UNKNOWN') return 'Rechazados antes de llegar a un endpoint'
  if (uri === 'NOT_FOUND') return 'Ruta inexistente'
  return `${method ?? ''} ${uri}`.trim()
}

export function Api({ res, bs, step }: Vista) {
  const http = useMemo(() => pick(res, 'http.server.requests'), [res])

  const trafico: ChartSeries[] = useMemo(
    () => [{ key: 'pedidos', label: 'Pedidos', color: SERIE[0], values: rate(merge(http), bs) }],
    [http, bs],
  )

  const errores: ChartSeries[] = useMemo(() => {
    const clases = group(http, (t) => claseHttp(t.status))
    return [
      { key: '4xx', label: 'Del cliente (4xx)', color: ESTADO.aviso, values: rate(clases.get('4xx'), bs) },
      { key: '5xx', label: 'Del servidor (5xx)', color: ESTADO.critico, values: rate(clases.get('5xx'), bs) },
    ]
  }, [http, bs])

  const latencia: ChartSeries[] = useMemo(() => {
    const todo = merge(http)
    return [
      { key: 'p50', label: 'p50', color: ORDINAL[0], values: field(todo, bs, 'p50') },
      { key: 'p95', label: 'p95', color: ORDINAL[1], values: field(todo, bs, 'p95') },
      { key: 'p99', label: 'p99', color: ORDINAL[2], values: field(todo, bs, 'p99') },
    ]
  }, [http, bs])

  const endpoints = useMemo(
    () =>
      filasDeTiempos(
        http,
        (t) => nombreDeEndpoint(t.method, t.uri),
        (t) => (claseHttp(t.status) === '5xx' ? 'error' : claseHttp(t.status) === '4xx' ? 'aviso' : 'ok'),
      ),
    [http],
  )

  return (
    <>
      <Panel title="Pedidos por minuto" subtitle="Todo lo que atendió la API" span={4} table={() => tablaDeSeries(bs, step, trafico, porMinuto)}>
        <TimeChart buckets={bs} step={step} series={trafico} mode="area" format={porMinuto} label="Pedidos por minuto atendidos por la API" />
      </Panel>

      <Panel
        title="Respuestas con error"
        subtitle="Por minuto. 4xx: el pedido estaba mal o sin permiso; 5xx: falló el backend"
        span={4}
        table={() => tablaDeSeries(bs, step, errores, porMinuto)}
      >
        <TimeChart buckets={bs} step={step} series={errores} mode="stack" format={porMinuto} totalLabel="En total" minTop={1} label="Respuestas con error por minuto, del cliente y del servidor" />
      </Panel>

      <Panel
        title="Tiempo de respuesta"
        subtitle="p50 de todos los pedidos; p95 y p99 del endpoint más lento de cada intervalo"
        span={4}
        table={() => tablaDeSeries(bs, step, latencia, ms)}
      >
        <TimeChart buckets={bs} step={step} series={latencia} mode="line" format={ms} axisFormat={msEje} label="Tiempo de respuesta de la API: p50, p95 y p99" />
      </Panel>

      <Panel title="Endpoints" subtitle="Ordenados por cantidad de pedidos en el rango" span={12}>
        <TablaDeDatos
          tabla={{
            columnas: ['Endpoint', 'Pedidos', 'Errores 5xx', 'Errores 4xx', 'Promedio', 'p95 más alto', 'Más lento'],
            filas: endpoints.slice(0, 15).map((f) => [
              f.clave,
              num(f.cantidad),
              f.errores ? `${num(f.errores)} (${pct(f.errores / f.cantidad)})` : '0',
              f.avisos ? `${num(f.avisos)} (${pct(f.avisos / f.cantidad)})` : '0',
              f.promedio === null ? '—' : ms(f.promedio),
              f.p95 === null ? '—' : ms(f.p95),
              f.max === null ? '—' : ms(f.max),
            ]),
          }}
        />
      </Panel>
    </>
  )
}
