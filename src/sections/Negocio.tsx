import { useMemo } from 'react'
import { Stat } from '../components/Figures.tsx'
import { MasDetalle, Panel } from '../components/Panel.tsx'
import { RankedBars } from '../components/RankedBars.tsx'
import { TimeChart, tablaDeSeries } from '../components/TimeChart.tsx'
import type { ChartSeries } from '../components/TimeChart.tsx'
import { claseHttp, counts, first, group, last, mean, merge, pick, totalCount } from '../lib/derive.ts'
import { num } from '../lib/format.ts'
import { ESTADO, SERIE } from '../lib/palette.ts'
import type { Vista } from '../lib/view.ts'

const enElIntervalo = (v: number) => num(v)

const EVENTOS: Record<string, string> = {
  ticket_upload_photo_ok: 'Ticket subido por foto',
  ticket_upload_photo_error: 'Falló la subida por foto',
  ticket_upload_pdf_ok: 'Ticket subido en PDF',
  ticket_upload_pdf_error: 'Falló la subida en PDF',
  product_followed: 'Producto seguido',
  logout: 'Cierre de sesión',
}

function crecimiento(valores: (number | null)[], frase: string): string | undefined {
  const a = first(valores)
  const b = last(valores)
  if (a === null || b === null) return undefined
  const d = Math.round(b - a)
  return d === 0 ? `Sin cambios en ${frase}` : `${d > 0 ? '+' : '−'}${num(Math.abs(d))} en ${frase}`
}

export function Negocio({ res, bs, step, rango }: Vista) {
  const usuarios = useMemo(() => mean(merge(pick(res, 'ofertar.users.total')), bs), [res, bs])
  const tickets = useMemo(() => mean(merge(pick(res, 'ofertar.tickets.total')), bs), [res, bs])

  const http = useMemo(() => pick(res, 'http.server.requests'), [res])

  const ingresos: ChartSeries[] = useMemo(() => {
    const login = group(
      http.filter((s) => s.tags.method === 'POST' && s.tags.uri === '/auth/login'),
      (t) => (claseHttp(t.status) === 'ok' ? 'ok' : 'fallido'),
    )
    return [
      { key: 'ok', label: 'Ingresos correctos', color: ESTADO.bien, values: counts(login.get('ok'), bs) },
      { key: 'fallido', label: 'Intentos fallidos', color: ESTADO.aviso, values: counts(login.get('fallido'), bs) },
    ]
  }, [http, bs])

  const registros: ChartSeries[] = useMemo(() => {
    const altas = merge(http.filter((s) => s.tags.method === 'POST' && s.tags.uri === '/auth/register' && claseHttp(s.tags.status) === 'ok'))
    return [{ key: 'registros', label: 'Cuentas nuevas', color: SERIE[0], values: counts(altas, bs) }]
  }, [http, bs])

  const procesados: ChartSeries[] = useMemo(() => {
    const estados = group(pick(res, 'ofertar.tickets.processed'), (t) => t.status ?? 'otro')
    return [
      { key: 'processed', label: 'Leídos bien', color: ESTADO.bien, values: counts(estados.get('processed'), bs) },
      { key: 'duplicate', label: 'Duplicados', color: ESTADO.aviso, values: counts(estados.get('duplicate'), bs) },
      { key: 'failed', label: 'No se pudieron leer', color: ESTADO.critico, values: counts(estados.get('failed'), bs) },
    ]
  }, [res, bs])

  const eventos = useMemo(() => {
    const porNombre = group(pick(res, 'app.events'), (t) => t.name ?? 'otros')
    return [...porNombre.entries()]
      .map(([nombre, puntos]) => ({ label: EVENTOS[nombre] ?? nombre, value: totalCount(puntos) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
  }, [res])

  const ultimoUsuarios = last(usuarios)
  const ultimoTickets = last(tickets)

  return (
    <>
      <div className="grilla">
        <Panel title="Usuarios registrados" subtitle="Si la base de usuarios crece" span={3}>
          <Stat label="Cuentas en total" value={ultimoUsuarios === null ? '—' : num(Math.round(ultimoUsuarios))} delta={crecimiento(usuarios, rango.phrase)} trend={usuarios} />
        </Panel>

        <Panel title="Tickets guardados" subtitle="Cuántos tickets de compra cargó la gente en total" span={3}>
          <Stat label="Tickets en total" value={ultimoTickets === null ? '—' : num(Math.round(ultimoTickets))} delta={crecimiento(tickets, rango.phrase)} trend={tickets} />
        </Panel>

        <Panel
          title="Ingresos a la app"
          subtitle="Cuánta gente entra con su cuenta, y cuántos intentos fallan"
          pista="Algunos intentos fallidos son normales (claves mal escritas). Si el amarillo supera al verde, puede haber un problema con el login o alguien probando claves."
          span={6}
          table={() => tablaDeSeries(bs, step, ingresos, enElIntervalo)}
        >
          <TimeChart buckets={bs} step={step} series={ingresos} mode="stack" format={enElIntervalo} totalLabel="En total" height={170} label="Inicios de sesión correctos y fallidos por intervalo" />
        </Panel>

        <Panel
          title="Tickets procesados"
          subtitle="Si la lectura automática de tickets está funcionando"
          pista="Verde: el OCR leyó el ticket. Amarillo: ya estaba cargado. Rojo: no se pudo leer; si crece, mirá «Servicios externos» en Infraestructura."
          span={6}
          table={() => tablaDeSeries(bs, step, procesados, enElIntervalo)}
        >
          <TimeChart buckets={bs} step={step} series={procesados} mode="stack" format={enElIntervalo} totalLabel="En total" label="Tickets procesados por intervalo según su resultado" />
        </Panel>

        <Panel title="Acciones en la app" subtitle="Qué hace la gente con OfertAR: las funciones más usadas" pista="Sirve para ver qué funciones se aprovechan y cuáles casi no se usan." span={6}>
          <RankedBars items={eventos} format={num} empty="Todavía no llegaron eventos de la app en este rango." />
        </Panel>
      </div>

      <MasDetalle texto="Ver cuentas nuevas por intervalo">
        <Panel
          title="Cuentas nuevas"
          subtitle="En qué momentos se registra gente nueva"
          pista="Útil para medir el efecto de una campaña o una publicación: los registros deberían subir justo después."
          span={12}
          table={() => tablaDeSeries(bs, step, registros, enElIntervalo)}
        >
          <TimeChart buckets={bs} step={step} series={registros} mode="stack" format={enElIntervalo} height={170} label="Cuentas nuevas por intervalo" />
        </Panel>
      </MasDetalle>
    </>
  )
}
