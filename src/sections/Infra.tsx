import { useMemo } from 'react'
import { Meter } from '../components/Figures.tsx'
import { Panel } from '../components/Panel.tsx'
import { RankedBars } from '../components/RankedBars.tsx'
import { TimeChart, tablaDeSeries } from '../components/TimeChart.tsx'
import type { ChartSeries } from '../components/TimeChart.tsx'
import { esExternos, esRateLimit } from '../lib/custom.ts'
import type { Bucket } from '../lib/derive.ts'
import { field, filasDeTiempos, group, last, mean, merge, mergeGroups, pick, rate, topN } from '../lib/derive.ts'
import { megas, ms, msEje, num, pct } from '../lib/format.ts'
import { ESTADO, OTROS, SERIE, colorDe } from '../lib/palette.ts'
import type { SeriesResponse } from '../lib/types.ts'
import type { Vista } from '../lib/view.ts'

const porMinuto = (v: number) => `${num(v)} por min`
const porcentaje = (v: number) => pct(v)
const cantidad = (v: number) => num(Math.round(v * 10) / 10)

/** Promedio por intervalo de un gauge (sumando las series que tenga). */
function gauge(res: SeriesResponse, bs: Bucket[], nombre: string): (number | null)[] {
  return mean(merge(pick(res, nombre)), bs)
}

export function Infra({ res, bs, step, nombres }: Vista) {
  // Cada panel aparece solo si el proyecto expone la métrica de la que sale.
  const hay = (...metricas: string[]) => metricas.some((m) => nombres.has(m))
  const hayExternos = [...nombres].some(esExternos)
  const hayRateLimit = [...nombres].some(esRateLimit)

  const heap = useMemo(() => {
    const usado = merge(pick(res, 'jvm.memory.used', (t) => t.area === 'heap'))
    const tope = last(mean(merge(pick(res, 'jvm.memory.max', (t) => t.area === 'heap')), bs))
    const pico: ChartSeries[] = [{ key: 'heap', label: 'Heap en uso', color: SERIE[0], values: field(usado, bs, 'max') }]
    return { serie: pico, actual: last(mean(usado, bs)), tope }
  }, [res, bs])

  const cpu: ChartSeries[] = useMemo(
    () => [
      { key: 'proceso', label: 'El backend', color: SERIE[0], values: gauge(res, bs, 'process.cpu.usage') },
      { key: 'sistema', label: 'Todo el servidor', color: SERIE[1], values: gauge(res, bs, 'system.cpu.usage') },
    ],
    [res, bs],
  )

  const pool = useMemo(() => {
    const series: ChartSeries[] = [
      { key: 'activas', label: 'En uso', color: SERIE[0], values: field(merge(pick(res, 'hikaricp.connections.active')), bs, 'max') },
      { key: 'libres', label: 'Libres', color: SERIE[1], values: gauge(res, bs, 'hikaricp.connections.idle') },
      { key: 'esperando', label: 'Pedidos esperando', color: SERIE[2], values: field(merge(pick(res, 'hikaricp.connections.pending')), bs, 'max') },
    ]
    return { series, tope: last(gauge(res, bs, 'hikaricp.connections.max')), enUso: last(series[0].values) }
  }, [res, bs])

  const hilos: ChartSeries[] = useMemo(
    () => [{ key: 'hilos', label: 'Hilos', color: SERIE[0], values: gauge(res, bs, 'jvm.threads.live') }],
    [res, bs],
  )

  const externos = useMemo(() => {
    const llamadas = res.series.filter((s) => esExternos(s.name))
    const porHost = group(llamadas, (t) => t.host ?? 'desconocido')
    const { top, resto } = topN(porHost, 6)
    const series: ChartSeries[] = top.map((host) => ({
      key: host,
      label: host,
      color: colorDe('host', host),
      values: mean(porHost.get(host), bs),
    }))
    if (resto.length) series.push({ key: 'otros', label: `Otros (${resto.length})`, color: OTROS, values: mean(mergeGroups(porHost, resto), bs) })
    const filas = filasDeTiempos(llamadas, (t) => t.host ?? 'desconocido', (t) => (t.outcome === 'ok' ? 'ok' : 'error'))
    return { series, filas }
  }, [res, bs])

  const logs: ChartSeries[] = useMemo(() => {
    const niveles = group(pick(res, 'logback.events'), (t) => t.level ?? null)
    return [
      { key: 'warn', label: 'Advertencias (WARN)', color: ESTADO.aviso, values: rate(niveles.get('warn'), bs) },
      { key: 'error', label: 'Errores (ERROR)', color: ESTADO.critico, values: rate(niveles.get('error'), bs) },
    ]
  }, [res, bs])

  const consultas = useMemo(
    () =>
      filasDeTiempos(
        pick(res, 'spring.data.repository.invocations'),
        (t) => `${(t.repository ?? '').replace(/Repository$/, '')}.${t.method ?? ''}`,
        (t) => (t.state === 'SUCCESS' ? 'ok' : 'error'),
      ).slice(0, 8),
    [res],
  )

  const rechazos: ChartSeries[] = useMemo(() => {
    const reglas = group(
      res.series.filter((s) => esRateLimit(s.name)),
      (t) => t.regla ?? t.rule ?? 'otra',
    )
    const claves = [...reglas.keys()].sort()
    if (claves.length === 0) return [{ key: 'ninguno', label: 'Rechazados', color: SERIE[0], values: bs.map(() => 0) }]
    return claves.map((regla) => ({ key: regla, label: `Regla ${regla}`, color: colorDe('regla', regla), values: rate(reglas.get(regla), bs) }))
  }, [res, bs])

  return (
    <>
      {hay('jvm.memory.used') && (
        <Panel title="Memoria" subtitle="Pico de heap de la JVM en cada intervalo" span={4} table={() => tablaDeSeries(bs, step, heap.serie, megas)}>
          {heap.actual !== null && heap.tope !== null && (
            <Meter label="Ahora" value={heap.actual} max={heap.tope} text={`${megas(heap.actual)} de ${megas(heap.tope)}`} />
          )}
          <TimeChart buckets={bs} step={step} series={heap.serie} mode="area" format={megas} axisFormat={megas} height={150} label="Memoria heap en uso" />
        </Panel>
      )}

      {hay('process.cpu.usage', 'system.cpu.usage') && (
        <Panel title="Procesador" subtitle="Uso promedio de CPU" span={4} table={() => tablaDeSeries(bs, step, cpu, porcentaje)}>
          <TimeChart buckets={bs} step={step} series={cpu} mode="line" format={porcentaje} axisFormat={porcentaje} minTop={0.2} label="Uso de CPU del backend y del servidor" />
        </Panel>
      )}

      {hay('hikaricp.connections.active', 'hikaricp.connections.idle') && (
        <Panel title="Conexiones a la base" subtitle="Pool de conexiones (HikariCP)" span={4} table={() => tablaDeSeries(bs, step, pool.series, cantidad)}>
          {pool.enUso !== null && pool.tope !== null && (
            <Meter label="En uso ahora" value={pool.enUso} max={pool.tope} text={`${num(pool.enUso)} de ${num(pool.tope)}`} />
          )}
          <TimeChart buckets={bs} step={step} series={pool.series} mode="line" format={cantidad} height={150} minTop={4} label="Conexiones del pool: en uso, libres y pedidos esperando" />
        </Panel>
      )}

      {hayExternos && (
        <Panel
          title="Servicios externos"
          subtitle="Tiempo promedio de respuesta de cada servicio al que llama el backend"
          span={8}
          table={() => ({
            columnas: ['Servicio', 'Llamadas', 'Fallidas', 'Promedio', 'p95 más alto'],
            filas: externos.filas.map((f) => [
              f.clave,
              num(f.cantidad),
              f.errores ? `${num(f.errores)} (${pct(f.errores / f.cantidad)})` : '0',
              f.promedio === null ? '—' : ms(f.promedio),
              f.p95 === null ? '—' : ms(f.p95),
            ]),
          })}
        >
          <TimeChart buckets={bs} step={step} series={externos.series} mode="line" format={ms} axisFormat={msEje} label="Tiempo de respuesta de los servicios externos" />
        </Panel>
      )}

      {hay('logback.events') && (
        <Panel title="Mensajes de log" subtitle="Advertencias y errores por minuto" span={4} table={() => tablaDeSeries(bs, step, logs, porMinuto)}>
          <TimeChart buckets={bs} step={step} series={logs} mode="stack" format={porMinuto} totalLabel="En total" label="Mensajes de log de nivel WARN y ERROR por minuto" />
        </Panel>
      )}

      {hay('spring.data.repository.invocations') && (
        <Panel title="Consultas a la base" subtitle="Métodos de repositorio más llamados, con su tiempo promedio" span={6}>
          <RankedBars
            items={consultas.map((f) => ({ label: f.clave, value: f.cantidad, detail: f.promedio === null ? undefined : ms(f.promedio) }))}
            format={num}
            empty="Todavía no hay consultas registradas en este rango."
          />
        </Panel>
      )}

      {hay('jvm.threads.live') && (
        <Panel title="Hilos de la JVM" subtitle="Hilos vivos, promedio" span={3} table={() => tablaDeSeries(bs, step, hilos, cantidad)}>
          <TimeChart buckets={bs} step={step} series={hilos} mode="area" format={cantidad} height={170} label="Hilos vivos de la JVM" />
        </Panel>
      )}

      {hayRateLimit && (
        <Panel title="Rate limiting" subtitle="Pedidos rechazados por minuto" span={3} table={() => tablaDeSeries(bs, step, rechazos, porMinuto)}>
          <TimeChart buckets={bs} step={step} series={rechazos} mode="stack" format={porMinuto} height={170} label="Pedidos rechazados por el límite de pedidos por IP" />
        </Panel>
      )}
    </>
  )
}
