import { useMemo } from 'react'
import { MasDetalle, Panel, TablaDeDatos } from '../components/Panel.tsx'
import { TimeChart, tablaDeSeries } from '../components/TimeChart.tsx'
import type { ChartSeries } from '../components/TimeChart.tsx'
import { claseHttp, field, filasDeTiempos, group, merge, nivelHttp, pick, rate } from '../lib/derive.ts'
import { conPorcentaje, ms, msEje, num, oRaya, porMinuto } from '../lib/format.ts'
import { ESTADO, ORDINAL, SERIE } from '../lib/palette.ts'
import type { Vista } from '../lib/view.ts'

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
        (t) => nivelHttp(t.status),
      ),
    [http],
  )

  return (
    <>
      <div className="grilla">
        <Panel
          title="Pedidos por minuto"
          subtitle="Cuánto trabajo tiene el backend en cada momento"
          pista="Sube y baja con el uso de la app durante el día. Un salto grande sin motivo puede ser un error de la app reintentando, o un bot."
          span={4}
          table={() => tablaDeSeries(bs, step, trafico, porMinuto)}
        >
          <TimeChart buckets={bs} step={step} series={trafico} mode="area" format={porMinuto} label="Pedidos por minuto atendidos por la API" />
        </Panel>

        <Panel
          title="Respuestas con error"
          subtitle="Pedidos que no salieron bien, separados por quién tuvo la culpa"
          pista="Amarillo (4xx): el pedido llegó mal o sin permiso, como un login con la clave equivocada; algo de amarillo es normal. Rojo (5xx): falló el backend; siempre conviene revisarlo."
          span={4}
          table={() => tablaDeSeries(bs, step, errores, porMinuto)}
        >
          <TimeChart buckets={bs} step={step} series={errores} mode="stack" format={porMinuto} totalLabel="En total" minTop={1} label="Respuestas con error por minuto, del cliente y del servidor" />
        </Panel>

        <Panel
          title="Tiempo de respuesta"
          subtitle="Cuánto tarda la API en contestar"
          pista="p50 es lo que tarda un pedido típico. p95 y p99 muestran los casos más lentos (el 5 % y el 1 % peor). Si el p50 sube, todo anda lento; si solo suben p95 o p99, hay un endpoint puntual con problemas."
          span={4}
          table={() => tablaDeSeries(bs, step, latencia, ms)}
        >
          <TimeChart buckets={bs} step={step} series={latencia} mode="line" format={ms} axisFormat={msEje} label="Tiempo de respuesta de la API: p50, p95 y p99" />
        </Panel>
      </div>

      <MasDetalle texto="Ver el detalle por endpoint">
        <Panel
          title="Endpoints"
          subtitle="Cada ruta de la API, ordenada por cantidad de pedidos: sirve para encontrar cuál falla o cuál es lenta"
          span={12}
        >
          <TablaDeDatos
            tabla={{
              columnas: ['Endpoint', 'Pedidos', 'Errores 5xx', 'Errores 4xx', 'Promedio', 'p95 más alto', 'Más lento'],
              filas: endpoints.slice(0, 15).map((f) => [
                f.clave,
                num(f.cantidad),
                conPorcentaje(f.errores, f.cantidad),
                conPorcentaje(f.avisos, f.cantidad),
                oRaya(f.promedio, ms),
                oRaya(f.p95, ms),
                oRaya(f.max, ms),
              ]),
            }}
          />
        </Panel>
      </MasDetalle>
    </>
  )
}
