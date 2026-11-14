import { useMemo } from 'react'
import { Stat } from '../components/Figures.tsx'
import { Panel } from '../components/Panel.tsx'
import { RankedBars } from '../components/RankedBars.tsx'
import { TimeChart, tablaDeSeries } from '../components/TimeChart.tsx'
import type { ChartSeries } from '../components/TimeChart.tsx'
import { panelesPropios } from '../lib/custom.ts'
import type { PanelPropio } from '../lib/custom.ts'
import { claseHttp, counts, first, group, last, merge, pick, totalCount } from '../lib/derive.ts'
import type { Bucket } from '../lib/derive.ts'
import { ms, msEje, num } from '../lib/format.ts'
import { ESTADO, OTROS, SERIE, colorDe } from '../lib/palette.ts'
import type { Series, SeriesResponse } from '../lib/types.ts'
import type { Vista } from '../lib/view.ts'

const enElIntervalo = (v: number) => num(v)
const valor = (v: number) => num(Math.abs(v) >= 100 ? Math.round(v) : v)

function crecimiento(valores: (number | null)[], frase: string): string | undefined {
  const a = first(valores)
  const b = last(valores)
  if (a === null || b === null) return undefined
  const d = b - a
  if (Math.abs(d) < 0.005) return `Sin cambios en ${frase}`
  return `${d > 0 ? '+' : '−'}${valor(Math.abs(d))} en ${frase}`
}

const esLogin = (s: Series) => s.tags.method === 'POST' && s.tags.uri === '/auth/login'
const esRegistro = (s: Series) => s.tags.method === 'POST' && s.tags.uri === '/auth/register'

/** Si la sección Proyecto tiene algo para mostrar con estos datos. */
export function hayProyecto(res: SeriesResponse, bs: Bucket[]): boolean {
  const http = pick(res, 'http.server.requests')
  return panelesPropios(res, bs).length > 0 || http.some(esLogin) || http.some(esRegistro) || pick(res, 'app.events').length > 0
}

/**
 * Lo que es de cada proyecto y el monitor no conoce de antemano: sus métricas propias,
 * graficadas según su tipo, más tres lecturas que salen de convenciones comunes (el login
 * en POST /auth/login, el registro en POST /auth/register y los eventos de la app).
 */
export function Proyecto({ res, bs, step, rango }: Vista) {
  const propios = useMemo(() => panelesPropios(res, bs), [res, bs])
  const http = useMemo(() => pick(res, 'http.server.requests'), [res])

  const ingresos: ChartSeries[] | null = useMemo(() => {
    const login = http.filter(esLogin)
    if (login.length === 0) return null
    const porResultado = group(login, (t) => (claseHttp(t.status) === 'ok' ? 'ok' : 'fallido'))
    return [
      { key: 'ok', label: 'Ingresos correctos', color: ESTADO.bien, values: counts(porResultado.get('ok'), bs) },
      { key: 'fallido', label: 'Intentos fallidos', color: ESTADO.aviso, values: counts(porResultado.get('fallido'), bs) },
    ]
  }, [http, bs])

  const registros: ChartSeries[] | null = useMemo(() => {
    const registro = http.filter(esRegistro)
    if (registro.length === 0) return null
    const altas = merge(registro.filter((s) => claseHttp(s.tags.status) === 'ok'))
    return [{ key: 'registros', label: 'Cuentas nuevas', color: SERIE[0], values: counts(altas, bs) }]
  }, [http, bs])

  const eventos = useMemo(() => {
    const porNombre = group(pick(res, 'app.events'), (t) => t.name ?? 'otros')
    return [...porNombre.entries()]
      .map(([nombre, puntos]) => ({ label: nombre.replace(/[._-]+/g, ' '), value: totalCount(puntos) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
  }, [res])

  return (
    <>
      {propios.map((p) => (
        <Propio key={p.nombre} panel={p} bs={bs} step={step} frase={rango.phrase} />
      ))}

      {ingresos && (
        <Panel title="Inicios de sesión" subtitle="POST /auth/login por intervalo" span={6} table={() => tablaDeSeries(bs, step, ingresos, enElIntervalo)}>
          <TimeChart buckets={bs} step={step} series={ingresos} mode="stack" format={enElIntervalo} totalLabel="En total" height={170} label="Inicios de sesión correctos y fallidos por intervalo" />
        </Panel>
      )}

      {registros && (
        <Panel title="Cuentas nuevas" subtitle="POST /auth/register completados por intervalo" span={6} table={() => tablaDeSeries(bs, step, registros, enElIntervalo)}>
          <TimeChart buckets={bs} step={step} series={registros} mode="stack" format={enElIntervalo} height={170} label="Cuentas nuevas por intervalo" />
        </Panel>
      )}

      {eventos.length > 0 && (
        <Panel title="Acciones en la app" subtitle="Veces que pasó cada evento en el rango (app.events)" span={6}>
          <RankedBars items={eventos} format={num} empty="Todavía no llegaron eventos de la app en este rango." />
        </Panel>
      )}
    </>
  )
}

function Propio({ panel, bs, step, frase }: { panel: PanelPropio; bs: Bucket[]; step: number; frase: string }) {
  if (panel.tipo === 'cifra') {
    const valores = panel.series[0].values
    const ultimo = last(valores)
    return (
      <Panel title={panel.titulo} subtitle={panel.nombre} span={3}>
        <Stat label="Último valor" value={ultimo === null ? '—' : valor(ultimo)} delta={crecimiento(valores, frase)} trend={valores} />
      </Panel>
    )
  }

  const series: ChartSeries[] = panel.series.map((s) => ({
    key: s.clave,
    // Una sola serie no necesita identidad propia; varias la conservan entre refrescos.
    color: s.resto ? OTROS : panel.series.length === 1 ? SERIE[0] : colorDe(panel.nombre, s.clave),
    label: s.label,
    values: s.values,
  }))

  if (panel.tipo === 'tiempo') {
    return (
      <Panel title={panel.titulo} subtitle={`${panel.nombre} · duración promedio, ${num(panel.total)} en el rango`} span={6} table={() => tablaDeSeries(bs, step, series, ms)}>
        <TimeChart buckets={bs} step={step} series={series} mode="line" format={ms} axisFormat={msEje} height={170} label={`Duración promedio de ${panel.titulo}`} />
      </Panel>
    )
  }

  if (panel.tipo === 'nivel') {
    return (
      <Panel title={panel.titulo} subtitle={`${panel.nombre} · valor promedio por intervalo`} span={6} table={() => tablaDeSeries(bs, step, series, valor)}>
        <TimeChart buckets={bs} step={step} series={series} mode="line" format={valor} height={170} label={`Valor de ${panel.titulo}`} />
      </Panel>
    )
  }

  return (
    <Panel title={panel.titulo} subtitle={`${panel.nombre} · por intervalo, ${num(panel.total)} en el rango`} span={6} table={() => tablaDeSeries(bs, step, series, enElIntervalo)}>
      <TimeChart buckets={bs} step={step} series={series} mode="stack" format={enElIntervalo} totalLabel="En total" height={170} label={`${panel.titulo} por intervalo`} />
    </Panel>
  )
}
