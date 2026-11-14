import { useMemo } from 'react'
import { APP, panelesPropios } from '../lib/custom.ts'
import { claseHttp, field, group, last, merge, minutosCubiertos, overallMean, pick, sumar, totalCount, worst } from '../lib/derive.ts'
import { duracion, fechaLargaDe, ms, num, pct } from '../lib/format.ts'
import type { Vista } from '../lib/view.ts'

type Nivel = 'bien' | 'aviso' | 'critico'

const VEREDICTO: Record<Nivel, string> = {
  bien: 'Todo en orden',
  aviso: 'Para revisar',
  critico: 'Hay un problema',
}

/** El estado nunca se dice solo con color: cada nivel tiene su ícono y su texto. */
function Icono({ nivel }: { nivel: Nivel }) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" className={`icono icono-${nivel}`}>
      <circle cx="10" cy="10" r="9" />
      {nivel === 'bien' && <path d="M5.8 10.4l2.8 2.8 5.6-6" />}
      {nivel === 'aviso' && <path d="M10 5.5v5.5M10 14.2v.3" />}
      {nivel === 'critico' && <path d="M6.8 6.8l6.4 6.4M13.2 6.8l-6.4 6.4" />}
    </svg>
  )
}

/**
 * El resumen del rango, impreso como un ticket de compra. Arriba qué proyecto y qué rango,
 * en el medio el detalle por rubro (solo los que el proyecto tiene) y abajo el veredicto.
 */
export function Ticket({ vista }: { vista: Vista }) {
  const { proyecto, res, bs, nombres, rango, errores, status, ahora } = vista

  const r = useMemo(() => {
    const http = pick(res, 'http.server.requests')
    const todo = merge(http)
    const pedidos = totalCount(todo)
    const errores5xx = totalCount(merge(http.filter((s) => claseHttp(s.tags.status) === '5xx')))
    const minutos = minutosCubiertos(bs)
    const activos = sumar([...group(pick(res, 'app.devices.active'), (t) => t.platform ?? 'otros').values()].map((m) => field(m, bs, 'max')))
    // Hasta cuatro métricas propias: el último valor de un gauge o el total de un contador.
    const propias: [nombre: string, valor: string][] = panelesPropios(res, bs)
      .filter((p) => p.tipo === 'cifra' || p.tipo === 'conteo')
      .slice(0, 4)
      .map((p) => {
        const ultimo = last(p.series[0].values)
        return [p.titulo, p.tipo === 'conteo' ? num(p.total) : ultimo === null ? '—' : num(Math.round(ultimo))]
      })
    return {
      pedidos,
      porMinuto: minutos > 0 ? pedidos / minutos : 0,
      tasa5xx: pedidos > 0 ? errores5xx / pedidos : 0,
      promedio: overallMean(todo),
      p95: worst(todo, 'p95'),
      activos: last(activos),
      pantallas: totalCount(merge(pick(res, 'app.screen.views'))),
      erroresApp: totalCount(merge(pick(res, 'app.errors'))),
      propias,
      esperaDePool: (worst(merge(pick(res, 'hikaricp.connections.pending')), 'max') ?? 0) > 0,
    }
  }, [res, bs])

  const sinMuestra = status.lastSampleTs === null ? null : ahora - (status.lastSampleTs + 60)
  const fatales = errores.filter((e) => e.fatal).length

  const motivos: { nivel: Nivel; texto: string }[] = []
  if (r.tasa5xx >= 0.05) motivos.push({ nivel: 'critico', texto: `${pct(r.tasa5xx)} de los pedidos terminó en error del servidor.` })
  else if (r.tasa5xx >= 0.01) motivos.push({ nivel: 'aviso', texto: `${pct(r.tasa5xx)} de los pedidos terminó en error del servidor.` })
  if (!status.enabled) motivos.push({ nivel: 'aviso', texto: 'Las métricas están apagadas en el backend del proyecto.' })
  else if (sinMuestra === null) motivos.push({ nivel: 'aviso', texto: 'El backend todavía no guardó ninguna muestra.' })
  else if (sinMuestra > 180) motivos.push({ nivel: 'aviso', texto: `El backend no guarda muestras desde hace ${duracion(sinMuestra)}.` })
  if (fatales > 0) motivos.push({ nivel: 'aviso', texto: fatales === 1 ? 'Un error cerró la app.' : `${fatales} errores cerraron la app.` })
  if (r.esperaDePool) motivos.push({ nivel: 'aviso', texto: 'Hubo pedidos esperando una conexión a la base.' })
  const nivel: Nivel = motivos.some((m) => m.nivel === 'critico') ? 'critico' : motivos.length ? 'aviso' : 'bien'

  const rubros: [titulo: string, lineas: [nombre: string, valor: string][]][] = []
  if (nombres.has('http.server.requests')) {
    rubros.push([
      'API',
      [
        ['Pedidos atendidos', num(r.pedidos)],
        ['Por minuto, en promedio', num(r.porMinuto)],
        ['Errores del servidor', pct(r.tasa5xx)],
        ['Respuesta promedio', r.promedio === null ? '—' : ms(r.promedio)],
        ['p95 más alto', r.p95 === null ? '—' : ms(r.p95)],
      ],
    ])
  }
  if (APP.some((m) => nombres.has(m))) {
    rubros.push([
      'App',
      [
        ['Dispositivos activos ahora', r.activos === null ? '—' : num(Math.round(r.activos))],
        ['Pantallas vistas', num(r.pantallas)],
        ['Errores reportados', num(r.erroresApp)],
      ],
    ])
  }
  if (r.propias.length > 0) rubros.push(['Proyecto', r.propias])
  rubros.push([
    'Backend',
    [
      ['Encendido hace', duracion(status.uptimeSeconds)],
      ['Última muestra', sinMuestra === null ? 'ninguna' : `hace ${duracion(Math.max(0, sinMuestra))}`],
      ['Historia guardada', `${status.retentionDays} días`],
    ],
  ])

  return (
    <div className="ticket-sombra">
      <article className="ticket" aria-label="Resumen del rango">
        <header>
          <strong>{proyecto}</strong>
          <span>Resumen de {rango.phrase}</span>
          <time dateTime={new Date(ahora * 1000).toISOString()}>{fechaLargaDe(ahora)}</time>
        </header>

        {rubros.map(([titulo, lineas]) => (
          <section key={titulo}>
            <h3>{titulo}</h3>
            <dl>
              {lineas.map(([nombre, valor]) => (
                <div key={nombre}>
                  <dt>{nombre}</dt>
                  <span className="guia" aria-hidden="true" />
                  <dd>{valor}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <footer className={`veredicto veredicto-${nivel}`}>
          <Icono nivel={nivel} />
          <div>
            <strong>{VEREDICTO[nivel]}</strong>
            {motivos.length === 0 ? <p>Sin errores del servidor fuera de lo normal ni señales de alarma.</p> : motivos.map((m) => <p key={m.texto}>{m.texto}</p>)}
          </div>
        </footer>
      </article>
    </div>
  )
}
