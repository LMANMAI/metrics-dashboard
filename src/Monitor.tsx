import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Barra } from './components/Barra.tsx'
import { Ticket } from './components/Ticket.tsx'
import { BackendError } from './lib/api.ts'
import { RANGES, RANGO_INICIAL, REFRESCO_MS } from './lib/config.ts'
import { API, APP, INFRA, esExternos, esRateLimit, nombresPresentes } from './lib/custom.ts'
import { buckets } from './lib/derive.ts'
import type { Fuente } from './lib/types.ts'
import { useMetrics } from './lib/useMetrics.ts'
import type { Vista } from './lib/view.ts'
import { Api } from './sections/Api.tsx'
import { AppMovil } from './sections/AppMovil.tsx'
import { Infra } from './sections/Infra.tsx'
import { Proyecto, hayProyecto } from './sections/Proyecto.tsx'

const horaExacta = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/** Cada sección aparece solo si el proyecto expone alguna de las métricas que dibuja. */
const SECCIONES = [
  {
    id: 'api',
    titulo: 'API',
    bajada: 'Qué le piden al backend y cómo responde.',
    Contenido: Api,
    visible: (v: Vista) => API.some((m) => v.nombres.has(m)),
  },
  {
    id: 'app',
    titulo: 'App',
    bajada: 'Lo que pasa en los dispositivos, contado por la propia app.',
    Contenido: AppMovil,
    visible: (v: Vista) => APP.some((m) => v.nombres.has(m)),
  },
  {
    id: 'infraestructura',
    titulo: 'Infraestructura',
    bajada: 'El servidor por dentro y los servicios de los que depende.',
    Contenido: Infra,
    visible: (v: Vista) => INFRA.some((m) => v.nombres.has(m)) || [...v.nombres].some((n) => esExternos(n) || esRateLimit(n)),
  },
  {
    id: 'proyecto',
    titulo: 'Proyecto',
    bajada: 'Las métricas propias de este proyecto y para qué se lo está usando.',
    Contenido: Proyecto,
    visible: (v: Vista) => hayProyecto(v.res, v.bs),
  },
] as const

type Props = {
  fuente: Fuente
  /** Nombre del proyecto que se muestra en el resumen. */
  nombre: string
  /** Junto a la marca: el selector de proyecto. */
  izquierda?: ReactNode
  /** Al final de la barra: tema, ajustes, salir. */
  derecha: ReactNode
  /** Qué ofrecer cuando el proyecto no responde. */
  salidas?: ReactNode
}

/** El tablero de un proyecto (o de los datos de ejemplo): barra, resumen y secciones. */
export function Monitor({ fuente, nombre, izquierda, derecha, salidas }: Props) {
  const [rangoId, setRangoId] = useState(RANGO_INICIAL)
  const rango = RANGES.find((r) => r.id === rangoId) ?? RANGES[1]
  const { datos, rangoDeDatos, error, cargando, actualizar } = useMetrics(rango, fuente)
  const demo = fuente.tipo === 'demo'

  const vista: Vista | null = useMemo(() => {
    if (!datos || !rangoDeDatos) return null
    return {
      proyecto: nombre,
      res: datos.series,
      nombres: nombresPresentes(datos.catalog, datos.series),
      bs: buckets(datos.series, datos.fetchedAt),
      step: datos.series.step,
      rango: rangoDeDatos,
      errores: datos.errors,
      status: datos.status,
      ahora: datos.fetchedAt,
    }
  }, [datos, rangoDeDatos, nombre])

  const secciones = useMemo(() => (vista ? SECCIONES.filter((s) => s.visible(vista)) : []), [vista])
  const desactualizado = cargando && rangoDeDatos !== null && rangoDeDatos.id !== rango.id

  return (
    <div className="app">
      <Barra>
        {izquierda}

        <fieldset className="rangos">
          <legend>Rango de tiempo</legend>
          {RANGES.map((r) => (
            <label key={r.id}>
              <input type="radio" name="rango" value={r.id} checked={r.id === rangoId} onChange={() => setRangoId(r.id)} />
              <span>{r.label}</span>
            </label>
          ))}
        </fieldset>

        <div className="barra-acciones">
          <span className="barra-estado" aria-live="polite">
            {cargando ? 'Actualizando…' : datos ? `Actualizado ${horaExacta.format(datos.fetchedAt * 1000)}` : ''}
          </span>
          <button type="button" onClick={actualizar} title={`Se actualiza solo cada ${REFRESCO_MS / 1000} segundos`}>
            Actualizar
          </button>
          {derecha}
        </div>
      </Barra>

      {demo && (
        <p className="aviso aviso-demo" role="status">
          Estás viendo datos de ejemplo, generados en el navegador. No son métricas de ningún proyecto real.
        </p>
      )}

      {error && vista && !demo && (
        <p className="aviso aviso-error" role="alert">
          No se pudo actualizar ({error.message}). Lo que ves es de las {horaExacta.format(vista.ahora * 1000)}.
        </p>
      )}

      {!vista && error && (
        <main className="sin-backend">
          <h2>{error.message}</h2>
          <p>{error instanceof BackendError ? error.detalle : 'Ocurrió un error inesperado al pedir las métricas.'}</p>
          <div>
            <button type="button" className="boton-principal" onClick={actualizar}>
              Reintentar
            </button>
            {salidas}
          </div>
        </main>
      )}

      {!vista && !error && <p className="cargando">Cargando métricas…</p>}

      {vista && (
        <div className={desactualizado ? 'cuerpo cuerpo-atenuado' : 'cuerpo'}>
          <aside className="resumen">
            <Ticket vista={vista} />
            <nav aria-label="Secciones">
              {secciones.map((s) => (
                <a key={s.id} href={`#${s.id}`}>
                  {s.titulo}
                </a>
              ))}
            </nav>
          </aside>

          <main>
            {secciones.length === 0 && (
              <div className="sin-secciones">
                <h2>Todavía no hay métricas para mostrar</h2>
                <p>
                  El backend de {nombre} responde, pero no tiene muestras en {rango.phrase}. La primera aparece cuando cierra el primer
                  minuto desde que arrancó.
                </p>
              </div>
            )}
            {secciones.map(({ id, titulo, bajada, Contenido }) => (
              <section key={id} id={id} className="seccion">
                <header>
                  <h2>{titulo}</h2>
                  <p>{bajada}</p>
                </header>
                <div className="grilla">
                  <Contenido {...vista} />
                </div>
              </section>
            ))}
            <footer className="pie">
              Una muestra por minuto. Los conteos se muestran por minuto para que rangos con intervalos de distinto tamaño se puedan comparar.
              Cada gráfico tiene su tabla equivalente en «Ver tabla».
            </footer>
          </main>
        </div>
      )}
    </div>
  )
}
