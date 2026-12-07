import { useMemo } from 'react'
import { Panel } from '../components/Panel.tsx'
import { Ticket } from '../components/Ticket.tsx'
import { TimeChart, tablaDeSeries } from '../components/TimeChart.tsx'
import type { ChartSeries } from '../components/TimeChart.tsx'
import { claseHttp, counts, field, group, merge, pick, rate, sumar } from '../lib/derive.ts'
import { num, porMinuto } from '../lib/format.ts'
import { ESTADO, SERIE } from '../lib/palette.ts'
import type { Vista } from '../lib/view.ts'

const cantidad = (v: number) => num(Math.round(v * 10) / 10)

/** Un link al sector donde está el detalle de un gráfico. */
function VerMas({ a, texto }: { a: string; texto: string }) {
  return (
    <a className="ver-mas" href={`#${a}`}>
      {texto}
      <span aria-hidden="true"> →</span>
    </a>
  )
}

/**
 * La puerta de entrada: el veredicto del rango y una señal por sector. Quien necesita más,
 * sigue el link a la pestaña correspondiente.
 */
export function Resumen(vista: Vista) {
  const { res, bs, step } = vista

  const s = useMemo(() => {
    const http = pick(res, 'http.server.requests')
    const clases = group(http, (t) => claseHttp(t.status))
    const plataformas = group(pick(res, 'app.devices.active'), (t) => t.platform ?? 'otros')
    const tickets = group(pick(res, 'ofertar.tickets.processed'), (t) => t.status ?? 'otro')
    const trafico: ChartSeries[] = [{ key: 'pedidos', label: 'Pedidos', color: SERIE[0], values: rate(merge(http), bs) }]
    const errores: ChartSeries[] = [{ key: '5xx', label: 'Errores del servidor (5xx)', color: ESTADO.critico, values: rate(clases.get('5xx'), bs) }]
    const dispositivos: ChartSeries[] = [
      { key: 'activos', label: 'Dispositivos', color: SERIE[0], values: sumar([...plataformas.values()].map((m) => field(m, bs, 'max'))) },
    ]
    const ocr: ChartSeries[] = [
      { key: 'bien', label: 'Leídos bien', color: ESTADO.bien, values: counts(tickets.get('processed'), bs) },
      { key: 'mal', label: 'No se pudieron leer', color: ESTADO.critico, values: counts(tickets.get('failed'), bs) },
    ]
    return { trafico, errores, dispositivos, ocr }
  }, [res, bs])

  return (
    <div className="resumen-grilla">
      <Ticket vista={vista} />

      <div className="grilla">
        <Panel
          title="Uso de la API"
          subtitle="Cuántos pedidos atiende el backend por minuto"
          pista="Sube al mediodía y a la noche, cuando más se usa la app. Una caída brusca a cero suele querer decir que el backend dejó de responder."
          span={6}
          table={() => tablaDeSeries(bs, step, s.trafico, porMinuto)}
        >
          <TimeChart buckets={bs} step={step} series={s.trafico} mode="area" format={porMinuto} height={150} label="Pedidos por minuto atendidos por la API" />
          <VerMas a="api" texto="Más sobre la API" />
        </Panel>

        <Panel
          title="Fallas del servidor"
          subtitle="Pedidos por minuto que terminaron en error del backend (5xx)"
          pista="Lo normal es cero o casi cero. Una columna aislada puede ser un pedido raro; varias seguidas indican un problema que hay que mirar."
          span={6}
          table={() => tablaDeSeries(bs, step, s.errores, porMinuto)}
        >
          <TimeChart buckets={bs} step={step} series={s.errores} mode="stack" format={porMinuto} minTop={1} height={150} label="Errores del servidor por minuto" />
          <VerMas a="api" texto="Ver qué endpoints fallan" />
        </Panel>

        <Panel
          title="Gente usando la app"
          subtitle="Teléfonos con la app abierta en los últimos 5 minutos"
          pista="Sigue el mismo ritmo que el uso de la API. Si la API sigue activa pero esto cae, puede que la app no esté mandando telemetría."
          span={6}
          table={() => tablaDeSeries(bs, step, s.dispositivos, cantidad)}
        >
          <TimeChart buckets={bs} step={step} series={s.dispositivos} mode="area" format={cantidad} minTop={4} height={150} label="Dispositivos activos" />
          <VerMas a="app" texto="Más sobre la app" />
        </Panel>

        <Panel
          title="Lectura de tickets"
          subtitle="Tickets que el OCR pudo leer y los que no, por intervalo"
          pista="El verde tiene que dominar. Si crece el rojo, el servicio de OCR está fallando o las fotos llegan en mal estado."
          span={6}
          table={() => tablaDeSeries(bs, step, s.ocr, num)}
        >
          <TimeChart buckets={bs} step={step} series={s.ocr} mode="stack" format={num} totalLabel="En total" height={150} label="Tickets leídos bien y fallidos por intervalo" />
          <VerMas a="negocio" texto="Más sobre el negocio" />
        </Panel>
      </div>
    </div>
  )
}
