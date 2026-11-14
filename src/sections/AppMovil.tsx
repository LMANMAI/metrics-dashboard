import { useMemo } from 'react'
import { Panel } from '../components/Panel.tsx'
import { RankedBars } from '../components/RankedBars.tsx'
import { TimeChart, tablaDeSeries } from '../components/TimeChart.tsx'
import type { ChartSeries } from '../components/TimeChart.tsx'
import { field, filasDeTiempos, group, mean, merge, pick, rate, totalCount } from '../lib/derive.ts'
import { diaHoraDe, ms, msEje, num } from '../lib/format.ts'
import { ESTADO, ORDINAL, OTROS, SERIE, colorDe } from '../lib/palette.ts'
import type { AppError } from '../lib/types.ts'
import type { Vista } from '../lib/view.ts'

const porMinuto = (v: number) => `${num(v)} por min`
const dispositivos = (v: number) => num(Math.round(v * 10) / 10)

const PLATAFORMAS: [clave: string, nombre: string, color: string][] = [
  ['android', 'Android', SERIE[0]],
  ['ios', 'iPhone', SERIE[1]],
  ['web', 'Web', SERIE[2]],
]

const TIPOS_DE_ERROR: Record<string, string> = {
  js: 'Error de JavaScript',
  promise: 'Promesa rechazada',
  contract: 'Respuesta fuera de contrato',
}

export const nombreDeError = (tipo: string): string => TIPOS_DE_ERROR[tipo] ?? tipo

export function AppMovil({ res, bs, step, errores }: Vista) {
  const activos: ChartSeries[] = useMemo(() => {
    const porPlataforma = group(pick(res, 'app.devices.active'), (t) => t.platform ?? 'otros')
    return PLATAFORMAS.map(([clave, nombre, color]) => ({ key: clave, label: nombre, color, values: field(porPlataforma.get(clave), bs, 'max') }))
  }, [res, bs])

  const pedidos = useMemo(() => pick(res, 'app.api.requests'), [res])

  const resultados: ChartSeries[] = useMemo(() => {
    const porResultado = group(pedidos, (t) =>
      t.outcome === 'ok' ? 'ok' : t.outcome === 'http_4xx' ? '4xx' : t.outcome === 'http_5xx' ? '5xx' : 'red',
    )
    return [
      { key: '4xx', label: 'Rechazados (4xx)', color: ESTADO.aviso, values: rate(porResultado.get('4xx'), bs) },
      { key: 'red', label: 'Sin conexión o sin respuesta', color: ESTADO.serio, values: rate(porResultado.get('red'), bs) },
      { key: '5xx', label: 'Error del servidor (5xx)', color: ESTADO.critico, values: rate(porResultado.get('5xx'), bs) },
    ]
  }, [pedidos, bs])

  const latencia: ChartSeries[] = useMemo(() => {
    const todo = merge(pedidos)
    return [
      { key: 'p50', label: 'p50', color: ORDINAL[0], values: field(todo, bs, 'p50') },
      { key: 'p95', label: 'p95', color: ORDINAL[2], values: field(todo, bs, 'p95') },
    ]
  }, [pedidos, bs])

  const arranque: ChartSeries[] = useMemo(() => {
    const porPlataforma = group(pick(res, 'app.start'), (t) => t.platform ?? 'otros')
    return PLATAFORMAS.filter(([clave]) => porPlataforma.has(clave)).map(([clave, nombre, color]) => ({
      key: clave,
      label: nombre,
      color,
      values: mean(porPlataforma.get(clave), bs),
    }))
  }, [res, bs])

  const pantallas = useMemo(() => {
    const vistas = group(pick(res, 'app.screen.views'), (t) => t.screen ?? 'otros')
    const tiempos = filasDeTiempos(pick(res, 'app.screen.time'), (t) => t.screen ?? 'otros', () => 'ok')
    const tiempoDe = new Map(tiempos.map((f) => [f.clave, f.promedio]))
    return [...vistas.entries()]
      .map(([pantalla, puntos]) => {
        const promedio = tiempoDe.get(pantalla)
        return { label: pantalla, value: totalCount(puntos), detail: promedio == null ? undefined : `${ms(promedio)} en pantalla` }
      })
      .sort((a, b) => b.value - a.value)
      .slice(0, 10)
  }, [res])

  const erroresPorTipo: ChartSeries[] = useMemo(() => {
    const porTipo = group(pick(res, 'app.errors'), (t) => t.kind ?? 'otros')
    const tipos = [...porTipo.keys()].sort()
    if (tipos.length === 0) return [{ key: 'ninguno', label: 'Errores', color: OTROS, values: bs.map(() => 0) }]
    return tipos.map((tipo) => ({ key: tipo, label: nombreDeError(tipo), color: colorDe('error-app', tipo), values: rate(porTipo.get(tipo), bs) }))
  }, [res, bs])

  return (
    <>
      <Panel
        title="Dispositivos activos"
        subtitle="Instalaciones que usaron la app en los últimos 5 minutos (pico del intervalo)"
        span={6}
        table={() => tablaDeSeries(bs, step, activos, dispositivos)}
      >
        <TimeChart buckets={bs} step={step} series={activos} mode="line" format={dispositivos} minTop={4} label="Dispositivos activos por plataforma" />
      </Panel>

      <Panel
        title="Pedidos que fallaron en el teléfono"
        subtitle="Por minuto, contados por la app: incluye los que nunca llegaron al backend"
        span={6}
        table={() => tablaDeSeries(bs, step, resultados, porMinuto)}
      >
        <TimeChart buckets={bs} step={step} series={resultados} mode="stack" format={porMinuto} totalLabel="En total" minTop={1} label="Pedidos de la app que fallaron, por minuto y por motivo" />
      </Panel>

      <Panel title="Pantallas más vistas" subtitle="Veces que se abrió cada pantalla y cuánto se quedó la gente" span={4}>
        <RankedBars items={pantallas} format={num} empty="Todavía no llegó telemetría de pantallas en este rango." />
      </Panel>

      <Panel
        title="Espera del usuario"
        subtitle="Lo que tarda un pedido contando la red del teléfono"
        span={4}
        table={() => tablaDeSeries(bs, step, latencia, ms)}
      >
        <TimeChart buckets={bs} step={step} series={latencia} mode="line" format={ms} axisFormat={msEje} label="Tiempo de respuesta visto desde la app: p50 y p95" />
      </Panel>

      <Panel
        title="Arranque de la app"
        subtitle="Desde que carga el JavaScript hasta que queda lista, promedio"
        span={4}
        table={() => tablaDeSeries(bs, step, arranque, ms)}
      >
        <TimeChart buckets={bs} step={step} series={arranque} mode="line" format={ms} axisFormat={msEje} label="Tiempo de arranque de la app por plataforma" />
      </Panel>

      <Panel title="Errores de la app" subtitle="Errores por minuto, por tipo" span={4} table={() => tablaDeSeries(bs, step, erroresPorTipo, porMinuto)}>
        <TimeChart buckets={bs} step={step} series={erroresPorTipo} mode="stack" format={porMinuto} totalLabel="En total" label="Errores reportados por la app por minuto" />
      </Panel>

      <Panel title="Últimos errores" subtitle="Lo que reportaron los teléfonos, del más nuevo al más viejo" span={8}>
        <ListaDeErrores errores={errores} />
      </Panel>
    </>
  )
}

function ListaDeErrores({ errores }: { errores: AppError[] }) {
  if (errores.length === 0) return <p className="vacio">Ningún teléfono reportó errores en este rango.</p>
  return (
    <ul className="errores" tabIndex={0}>
      {errores.slice(0, 30).map((e) => (
        <li key={e.id}>
          <div className="errores-linea">
            <span className={e.fatal ? 'sello sello-critico' : 'sello'}>{e.fatal ? 'Cerró la app' : nombreDeError(e.kind)}</span>
            <span className="errores-mensaje">{e.message}</span>
          </div>
          <div className="errores-meta">
            {[
              diaHoraDe(e.ts),
              e.screen ? `en ${e.screen}` : null,
              `${e.platform}${e.osVersion ? ` ${e.osVersion}` : ''}`,
              e.appVersion ? `app ${e.appVersion}` : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </div>
          {e.stack && (
            <details>
              <summary>Ver el stack</summary>
              <pre>{e.stack}</pre>
            </details>
          )}
        </li>
      ))}
    </ul>
  )
}
