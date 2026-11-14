import { useEffect, useMemo, useState } from 'react'
import { Ticket } from './components/Ticket.tsx'
import { BackendError } from './lib/api.ts'
import { API_URL, DEMO_AL_INICIO, RANGES, RANGO_INICIAL, REFRESCO_MS } from './lib/config.ts'
import { buckets } from './lib/derive.ts'
import { useMetrics } from './lib/useMetrics.ts'
import type { Vista } from './lib/view.ts'
import { Api } from './sections/Api.tsx'
import { AppMovil } from './sections/AppMovil.tsx'
import { Infra } from './sections/Infra.tsx'
import { Negocio } from './sections/Negocio.tsx'

type Tema = 'light' | 'dark'

const CLAVE_TEMA = 'ofertar-dashboard.tema'
const horaExacta = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

const SECCIONES = [
  { id: 'api', titulo: 'API', bajada: 'Qué le piden al backend y cómo responde.', Contenido: Api },
  { id: 'app', titulo: 'App', bajada: 'Lo que pasa en los teléfonos, contado por la propia app.', Contenido: AppMovil },
  { id: 'infraestructura', titulo: 'Infraestructura', bajada: 'El servidor por dentro y los servicios de los que depende.', Contenido: Infra },
  { id: 'negocio', titulo: 'Negocio', bajada: 'Para qué se está usando OfertAR.', Contenido: Negocio },
] as const

function temaInicial(): Tema {
  try {
    const guardado = localStorage.getItem(CLAVE_TEMA)
    if (guardado === 'light' || guardado === 'dark') return guardado
  } catch {
    // sin almacenamiento: se sigue al sistema
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [rangoId, setRangoId] = useState(RANGO_INICIAL)
  const [demo, setDemo] = useState(DEMO_AL_INICIO)
  const [tema, setTema] = useState<Tema>(temaInicial)
  const rango = RANGES.find((r) => r.id === rangoId) ?? RANGES[1]
  const { datos, rangoDeDatos, error, cargando, actualizar } = useMetrics(rango, demo)

  useEffect(() => {
    document.documentElement.dataset.theme = tema
  }, [tema])

  const cambiarTema = () => {
    const nuevo: Tema = tema === 'dark' ? 'light' : 'dark'
    setTema(nuevo)
    try {
      localStorage.setItem(CLAVE_TEMA, nuevo)
    } catch {
      // sin almacenamiento el tema dura lo que la pestaña
    }
  }

  const vista: Vista | null = useMemo(() => {
    if (!datos || !rangoDeDatos) return null
    return {
      res: datos.series,
      bs: buckets(datos.series, datos.fetchedAt),
      step: datos.series.step,
      rango: rangoDeDatos,
      errores: datos.errors,
      status: datos.status,
      ahora: datos.fetchedAt,
    }
  }, [datos, rangoDeDatos])

  const desactualizado = cargando && rangoDeDatos !== null && rangoDeDatos.id !== rango.id

  return (
    <div className="app">
      <header className="barra">
        <h1>
          OfertAR <span>Métricas</span>
        </h1>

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
          <label className="interruptor">
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            <span>Datos de ejemplo</span>
          </label>
          <button type="button" onClick={cambiarTema} aria-pressed={tema === 'dark'}>
            {tema === 'dark' ? 'Tema claro' : 'Tema oscuro'}
          </button>
        </div>
      </header>

      {demo && (
        <p className="aviso aviso-demo" role="status">
          Estás viendo datos de ejemplo, generados en el navegador. No son métricas reales de OfertAR.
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
          <p className="sin-backend-url">
            El tablero está consultando <code>{API_URL === '/api' ? '/api (Vite lo reenvía al backend configurado en VITE_PROXY_TARGET)' : API_URL}</code>
          </p>
          <div>
            <button type="button" className="boton-principal" onClick={actualizar}>
              Reintentar
            </button>
            <button type="button" onClick={() => setDemo(true)}>
              Ver con datos de ejemplo
            </button>
          </div>
        </main>
      )}

      {!vista && !error && <p className="cargando">Cargando métricas…</p>}

      {vista && (
        <div className={desactualizado ? 'cuerpo cuerpo-atenuado' : 'cuerpo'}>
          <aside className="resumen">
            <Ticket vista={vista} />
            <nav aria-label="Secciones">
              {SECCIONES.map((s) => (
                <a key={s.id} href={`#${s.id}`}>
                  {s.titulo}
                </a>
              ))}
            </nav>
          </aside>

          <main>
            {SECCIONES.map(({ id, titulo, bajada, Contenido }) => (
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
