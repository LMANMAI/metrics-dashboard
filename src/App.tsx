import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { IconoActualizar, IconoLuna, IconoSol, Marca } from './components/Iconos.tsx'
import { BackendError } from './lib/api.ts'
import { API_URL, DEMO_AL_INICIO, RANGES, RANGO_INICIAL, REFRESCO_MS } from './lib/config.ts'
import { buckets } from './lib/derive.ts'
import { useMetrics } from './lib/useMetrics.ts'
import { usePestana } from './lib/usePestana.ts'
import { useTema } from './lib/useTema.ts'
import type { Vista } from './lib/view.ts'
import { Api } from './sections/Api.tsx'
import { AppMovil } from './sections/AppMovil.tsx'
import { Infra } from './sections/Infra.tsx'
import { Negocio } from './sections/Negocio.tsx'
import { Resumen } from './sections/Resumen.tsx'

const horaExacta = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

/**
 * Una pestaña por sector: cada una responde una sola pregunta y dice para quién es, así cada
 * persona va directo a lo que necesita en vez de recorrer todos los gráficos juntos.
 */
const SECCIONES = [
  {
    id: 'resumen',
    titulo: 'Resumen',
    pregunta: '¿Anda todo bien?',
    descripcion: 'El estado general en una mirada: el ticket dice si hay algo para revisar y cada gráfico lleva al sector donde está el detalle.',
    paraQuien: 'Todo el equipo',
    Contenido: Resumen,
  },
  {
    id: 'api',
    titulo: 'API',
    pregunta: '¿El backend responde bien y rápido?',
    descripcion: 'Cuántos pedidos llegan, cuántos fallan y cuánto tardan. Es lo primero que hay que mirar si la app «anda mal».',
    paraQuien: 'Desarrollo backend',
    Contenido: Api,
  },
  {
    id: 'app',
    titulo: 'App',
    pregunta: '¿Cómo la vive la gente en el teléfono?',
    descripcion: 'Lo que cuenta la propia app: cuántos la usan, qué falla del lado del teléfono y qué errores aparecen en el código.',
    paraQuien: 'Desarrollo mobile',
    Contenido: AppMovil,
  },
  {
    id: 'infraestructura',
    titulo: 'Infraestructura',
    pregunta: '¿El servidor da abasto?',
    descripcion: 'Memoria, procesador y base de datos del servidor, y los servicios externos de los que depende OfertAR.',
    paraQuien: 'Backend e infraestructura',
    Contenido: Infra,
  },
  {
    id: 'negocio',
    titulo: 'Negocio',
    pregunta: '¿Se está usando OfertAR?',
    descripcion: 'Usuarios, tickets cargados e ingresos: cómo crece el producto y qué funciones se aprovechan.',
    paraQuien: 'Producto y gestión',
    Contenido: Negocio,
  },
] as const

type IdSeccion = (typeof SECCIONES)[number]['id']
const IDS: IdSeccion[] = SECCIONES.map((s) => s.id)

/** Alto de la barra fija, para que las pestañas se peguen justo debajo. */
function useAltoBarra() {
  const ref = useRef<HTMLElement | null>(null)
  const [alto, setAlto] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const obs = new ResizeObserver(() => setAlto(el.offsetHeight))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return [ref, alto] as const
}

export default function App() {
  const [rangoId, setRangoId] = useState(RANGO_INICIAL)
  const [demo, setDemo] = useState(DEMO_AL_INICIO)
  const [tema, alternarTema] = useTema()
  const [refBarra, altoBarra] = useAltoBarra()
  const rango = RANGES.find((r) => r.id === rangoId) ?? RANGES[1]
  const { datos, rangoDeDatos, error, cargando, actualizar } = useMetrics(rango, demo)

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

  const pestana = usePestana(IDS, 'resumen')
  const seccion = SECCIONES.find((s) => s.id === pestana) ?? SECCIONES[0]
  const desactualizado = cargando && rangoDeDatos !== null && rangoDeDatos.id !== rango.id
  const oscuro = tema === 'dark'

  return (
    <div className="app" style={{ '--alto-barra': `${altoBarra}px` } as CSSProperties}>
      <a className="saltar" href="#contenido">
        Saltar al tablero
      </a>

      <header className="barra" ref={refBarra}>
        <h1>
          <Marca />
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
          <button type="button" className="boton-barra" onClick={actualizar} disabled={cargando} title={`Se actualiza solo cada ${REFRESCO_MS / 1000} segundos`}>
            <IconoActualizar className={cargando ? 'girando' : undefined} />
            Actualizar
          </button>
          <label className="interruptor">
            <input type="checkbox" role="switch" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            <span>Datos de ejemplo</span>
          </label>
          <button
            type="button"
            className="boton-barra boton-icono"
            onClick={alternarTema}
            aria-label={oscuro ? 'Pasar a tema claro' : 'Pasar a tema oscuro'}
            title={oscuro ? 'Tema claro' : 'Tema oscuro'}
          >
            {oscuro ? <IconoSol /> : <IconoLuna />}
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
        <main id="contenido" className="sin-backend">
          <h2>{error.message}</h2>
          <p>{error instanceof BackendError ? error.detalle : 'Ocurrió un error inesperado al pedir las métricas.'}</p>
          <p className="sin-backend-url">
            El tablero está consultando <code>{API_URL === '/api' ? '/api (Vite lo reenvía al backend configurado en VITE_PROXY_TARGET)' : API_URL}</code>
          </p>
          <div>
            <button type="button" className="boton boton-principal" onClick={actualizar} disabled={cargando}>
              {cargando ? 'Reintentando…' : 'Reintentar'}
            </button>
            <button type="button" className="boton" onClick={() => setDemo(true)}>
              Ver con datos de ejemplo
            </button>
          </div>
        </main>
      )}

      {!vista && !error && (
        <main id="contenido" className="cargando" aria-busy="true">
          <span className="cargando-punto" aria-hidden="true" />
          Cargando métricas…
        </main>
      )}

      {vista && (
        <div className={desactualizado ? 'cuerpo cuerpo-atenuado' : 'cuerpo'} aria-busy={desactualizado}>
          <nav className="pestanas" aria-label="Secciones">
            {SECCIONES.map((s) => (
              <a key={s.id} href={`#${s.id}`} aria-current={s.id === seccion.id ? 'page' : undefined}>
                {s.titulo}
              </a>
            ))}
          </nav>

          <main id="contenido">
            <section className="seccion" aria-labelledby="seccion-titulo">
              <header className="seccion-intro">
                <div>
                  <h2 id="seccion-titulo">{seccion.titulo}</h2>
                  <p className="seccion-pregunta">{seccion.pregunta}</p>
                  <p>{seccion.descripcion}</p>
                </div>
                <p className="seccion-para">
                  Para: <strong>{seccion.paraQuien}</strong>
                </p>
              </header>
              <seccion.Contenido {...vista} />
            </section>

            <footer className="pie">
              Una muestra por minuto. Los conteos se muestran por minuto para que rangos con intervalos de distinto tamaño se puedan comparar.
              Cada gráfico tiene su tabla equivalente en «Ver tabla» y una explicación en «Cómo leerlo».
            </footer>
          </main>
        </div>
      )}
    </div>
  )
}
