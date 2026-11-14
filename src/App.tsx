import { useCallback, useEffect, useMemo, useState } from 'react'
import { Ajustes } from './Ajustes.tsx'
import { Login } from './Login.tsx'
import { Monitor } from './Monitor.tsx'
import { Barra, BotonTema } from './components/Barra.tsx'
import { DEMO_AL_INICIO } from './lib/config.ts'
import { alVencerSesion, api, mensajeDe } from './lib/session.ts'
import { useTema } from './lib/tema.ts'
import type { Fuente, Proyecto, Usuario } from './lib/types.ts'

/** undefined: todavía no se sabe si hay sesión. null: no hay. */
type Sesion = Usuario | null | undefined

const CLAVE_PROYECTO = 'monitor.proyecto'
const RUTA_AJUSTES = '#/ajustes'
const DEMO: Fuente = { tipo: 'demo' }

function recordado(): string | null {
  try {
    return localStorage.getItem(CLAVE_PROYECTO)
  } catch {
    return null
  }
}

/**
 * Decide qué pantalla va: los datos de ejemplo, el login, los ajustes o el tablero del
 * proyecto elegido. La sesión vive en una cookie que maneja el servidor del monitor.
 */
export default function App() {
  const [tema, cambiarTema] = useTema()
  const [demo, setDemo] = useState(DEMO_AL_INICIO)
  const [user, setUser] = useState<Sesion>(undefined)
  const [proyectos, setProyectos] = useState<Proyecto[] | null>(null)
  const [errorProyectos, setErrorProyectos] = useState<string | null>(null)
  const [elegido, setElegido] = useState<string | null>(recordado)
  const [enAjustes, setEnAjustes] = useState(() => window.location.hash === RUTA_AJUSTES)

  const botonTema = <BotonTema tema={tema} onCambiar={cambiarTema} />

  // ¿Hay sesión? Con la demo abierta no hace falta saberlo.
  useEffect(() => {
    if (demo || user !== undefined) return
    let vigente = true
    api<{ user: Usuario }>('GET', '/auth/me')
      .then((r) => vigente && setUser(r.user))
      .catch(() => vigente && setUser(null))
    return () => {
      vigente = false
    }
  }, [demo, user])

  useEffect(() => {
    alVencerSesion(() => setUser(null))
    return () => alVencerSesion(null)
  }, [])

  const traerProyectos = useCallback(async () => {
    try {
      setProyectos(await api<Proyecto[]>('GET', '/projects'))
      setErrorProyectos(null)
    } catch (e) {
      setErrorProyectos(mensajeDe(e))
    }
  }, [])

  useEffect(() => {
    if (user) void traerProyectos()
    else setProyectos(null)
  }, [user, traerProyectos])

  useEffect(() => {
    const alCambiar = () => setEnAjustes(window.location.hash === RUTA_AJUSTES)
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])

  const irA = (ajustes: boolean) => {
    window.location.hash = ajustes ? RUTA_AJUSTES : ''
    setEnAjustes(ajustes)
  }

  const elegir = (id: string) => {
    setElegido(id)
    try {
      localStorage.setItem(CLAVE_PROYECTO, id)
    } catch {
      // sin almacenamiento la elección dura lo que la pestaña
    }
  }

  const salir = async () => {
    try {
      await api('POST', '/auth/logout')
    } finally {
      setUser(null)
    }
  }

  const actual = proyectos?.find((p) => p.id === elegido) ?? proyectos?.[0] ?? null
  const fuente: Fuente | null = useMemo(() => (actual ? { tipo: 'proyecto', id: actual.id } : null), [actual?.id])

  if (demo) {
    return (
      <Monitor
        fuente={DEMO}
        nombre="Proyecto de ejemplo"
        derecha={
          <>
            {botonTema}
            <button type="button" onClick={() => setDemo(false)}>
              Salir de la demo
            </button>
          </>
        }
      />
    )
  }

  if (user === undefined) return <p className="cargando">Cargando…</p>

  if (user === null) return <Login onEntrar={setUser} onDemo={() => setDemo(true)} derecha={botonTema} />

  const cuenta = (
    <>
      {botonTema}
      {!enAjustes && (
        <button type="button" onClick={() => irA(true)}>
          Ajustes
        </button>
      )}
      <button type="button" onClick={() => void salir()} title={`Sesión de ${user.username}`}>
        Salir
      </button>
    </>
  )

  if (enAjustes && proyectos) {
    return <Ajustes user={user} proyectos={proyectos} onProyectos={traerProyectos} onVolver={() => irA(false)} derecha={cuenta} />
  }

  if (!proyectos || !actual || !fuente) {
    return (
      <div className="app">
        <Barra>
          <div className="barra-acciones">{cuenta}</div>
        </Barra>
        {errorProyectos ? (
          <main className="sin-backend">
            <h2>No se pudieron cargar los proyectos</h2>
            <p>{errorProyectos}</p>
            <div>
              <button type="button" className="boton-principal" onClick={() => void traerProyectos()}>
                Reintentar
              </button>
            </div>
          </main>
        ) : !proyectos ? (
          <p className="cargando">Cargando proyectos…</p>
        ) : (
          <main className="sin-backend">
            <h2>Todavía no hay proyectos vinculados</h2>
            <p>
              {user.role === 'admin'
                ? 'Vinculá el primero con la URL de su backend. Tiene que exponer /telemetry/** como indica el contrato (docs/CONTRATO.md).'
                : 'Pedile a una cuenta admin que vincule el primero.'}
            </p>
            <div>
              {user.role === 'admin' && (
                <button type="button" className="boton-principal" onClick={() => irA(true)}>
                  Vincular un proyecto
                </button>
              )}
              <button type="button" onClick={() => setDemo(true)}>
                Ver con datos de ejemplo
              </button>
            </div>
          </main>
        )}
      </div>
    )
  }

  return (
    <Monitor
      // Otro proyecto es otro tablero: no se arrastra nada del anterior.
      key={actual.id}
      fuente={fuente}
      nombre={actual.name}
      izquierda={
        <label className="barra-proyecto">
          <span className="solo-lectores">Proyecto</span>
          <select value={actual.id} onChange={(e) => elegir(e.target.value)}>
            {proyectos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      }
      derecha={cuenta}
      salidas={
        <>
          {user.role === 'admin' && (
            <button type="button" onClick={() => irA(true)}>
              Revisar el proyecto en Ajustes
            </button>
          )}
          <button type="button" onClick={() => setDemo(true)}>
            Ver con datos de ejemplo
          </button>
        </>
      }
    />
  )
}
