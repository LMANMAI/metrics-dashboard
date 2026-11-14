import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Barra } from './components/Barra.tsx'
import { api, mensajeDe } from './lib/session.ts'
import type { Proyecto, Usuario } from './lib/types.ts'

type Props = {
  user: Usuario
  proyectos: Proyecto[]
  /** Los proyectos cambiaron: hay que volver a pedirlos. */
  onProyectos: () => Promise<void>
  onVolver: () => void
  derecha: ReactNode
}

type Aviso = { ok: boolean; texto: string } | null

function Mensaje({ aviso }: { aviso: Aviso }) {
  if (!aviso) return null
  return (
    <p className={aviso.ok ? 'mensaje mensaje-ok' : 'mensaje mensaje-error'} role={aviso.ok ? 'status' : 'alert'}>
      {aviso.texto}
    </p>
  )
}

/** Un botón que pide confirmación en el lugar, sin diálogos. */
function Quitar({ onConfirmar, disabled, title }: { onConfirmar: () => void; disabled?: boolean; title?: string }) {
  const [preguntando, setPreguntando] = useState(false)
  if (!preguntando) {
    return (
      <button type="button" className="boton boton-chico" disabled={disabled} title={title} onClick={() => setPreguntando(true)}>
        Quitar
      </button>
    )
  }
  return (
    <>
      <button type="button" className="boton boton-chico boton-peligro" onClick={onConfirmar}>
        Sí, quitar
      </button>
      <button type="button" className="boton boton-chico" onClick={() => setPreguntando(false)}>
        Cancelar
      </button>
    </>
  )
}

export function Ajustes({ user, proyectos, onProyectos, onVolver, derecha }: Props) {
  return (
    <div className="app">
      <Barra>
        <div className="barra-acciones">
          <button type="button" onClick={onVolver}>
            Volver al tablero
          </button>
          {derecha}
        </div>
      </Barra>
      <main className="ajustes">
        <h2>Ajustes</h2>
        {user.role === 'admin' && <Proyectos proyectos={proyectos} onCambio={onProyectos} />}
        {user.role === 'admin' && <Cuentas yo={user} />}
        <MiCuenta user={user} />
      </main>
    </div>
  )
}

// ── Proyectos ──

type Borrador = { id: string | null; name: string; baseUrl: string; key: string; quitarClave: boolean }
const VACIO: Borrador = { id: null, name: '', baseUrl: '', key: '', quitarClave: false }

function Proyectos({ proyectos, onCambio }: { proyectos: Proyecto[]; onCambio: () => Promise<void> }) {
  const [borrador, setBorrador] = useState<Borrador | null>(proyectos.length === 0 ? VACIO : null)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [ocupado, setOcupado] = useState(false)
  const editado = borrador?.id ? proyectos.find((p) => p.id === borrador.id) : undefined

  /** Lo que se manda de la clave: sin el campo queda como está; null la quita. */
  const clave = (b: Borrador): { key?: string | null } => (b.key.trim() ? { key: b.key.trim() } : b.quitarClave ? { key: null } : {})

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    if (!borrador) return
    setOcupado(true)
    setAviso(null)
    try {
      const cuerpo = { name: borrador.name, baseUrl: borrador.baseUrl, ...clave(borrador) }
      if (borrador.id) await api('PUT', `/projects/${borrador.id}`, cuerpo)
      else await api('POST', '/projects', cuerpo)
      await onCambio()
      setBorrador(null)
      setAviso({ ok: true, texto: borrador.id ? 'Proyecto actualizado.' : 'Proyecto vinculado. Ya aparece en el selector del tablero.' })
    } catch (err) {
      setAviso({ ok: false, texto: mensajeDe(err) })
    } finally {
      setOcupado(false)
    }
  }

  const probar = async () => {
    if (!borrador) return
    setOcupado(true)
    setAviso(null)
    try {
      const r = await api<{ ok: boolean; message: string }>('POST', '/projects/test', {
        id: borrador.id ?? undefined,
        baseUrl: borrador.baseUrl,
        ...clave(borrador),
      })
      setAviso({ ok: r.ok, texto: r.message })
    } catch (err) {
      setAviso({ ok: false, texto: mensajeDe(err) })
    } finally {
      setOcupado(false)
    }
  }

  const quitar = async (p: Proyecto) => {
    setAviso(null)
    try {
      await api('DELETE', `/projects/${p.id}`)
      await onCambio()
      setAviso({ ok: true, texto: `Se quitó ${p.name}. Sus métricas siguen en su propio backend.` })
    } catch (err) {
      setAviso({ ok: false, texto: mensajeDe(err) })
    }
  }

  return (
    <section className="bloque" aria-labelledby="ajustes-proyectos">
      <header>
        <h3 id="ajustes-proyectos">Proyectos</h3>
        <p>
          Cualquier backend que exponga <code>/telemetry/**</code> como indica el contrato (<code>docs/CONTRATO.md</code>) se puede vincular. El monitor
          le pide las métricas en el momento; no guarda copias.
        </p>
      </header>

      {proyectos.length > 0 && (
        <div className="tabla-scroll">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">URL del backend</th>
                <th scope="col">Clave de lectura</th>
                <th scope="col">
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {proyectos.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td className="celda-url">{p.baseUrl}</td>
                  <td>{p.hasKey ? 'Configurada' : 'Sin clave'}</td>
                  <td className="celda-acciones">
                    <button type="button" className="boton boton-chico" onClick={() => setBorrador({ id: p.id, name: p.name, baseUrl: p.baseUrl, key: '', quitarClave: false })}>
                      Editar
                    </button>
                    <Quitar onConfirmar={() => void quitar(p)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {borrador ? (
        <form className="formulario" onSubmit={guardar}>
          <h4>{borrador.id ? `Editar ${editado?.name ?? 'proyecto'}` : 'Vincular un proyecto'}</h4>
          <label className="campo">
            <span>Nombre</span>
            <input required maxLength={60} value={borrador.name} onChange={(e) => setBorrador({ ...borrador, name: e.target.value })} />
          </label>
          <label className="campo">
            <span>URL del backend</span>
            <input required type="url" placeholder="https://api.miproyecto.com" value={borrador.baseUrl} onChange={(e) => setBorrador({ ...borrador, baseUrl: e.target.value })} />
            <small>La raíz, sin /telemetry. El monitor la consulta desde su servidor, no desde tu navegador.</small>
          </label>
          <label className="campo">
            <span>Clave de lectura</span>
            <input
              type="password"
              autoComplete="off"
              maxLength={200}
              placeholder={editado?.hasKey ? 'Sin cambios' : 'Opcional'}
              value={borrador.key}
              onChange={(e) => setBorrador({ ...borrador, key: e.target.value, quitarClave: false })}
            />
            <small>Si el backend protege sus métricas, la clave que espera en el header X-Monitor-Key.</small>
          </label>
          {editado?.hasKey && !borrador.key && (
            <label className="casilla">
              <input type="checkbox" checked={borrador.quitarClave} onChange={(e) => setBorrador({ ...borrador, quitarClave: e.target.checked })} />
              <span>Quitar la clave guardada</span>
            </label>
          )}
          <div className="formulario-acciones">
            <button type="submit" className="boton boton-principal" disabled={ocupado}>
              {borrador.id ? 'Guardar cambios' : 'Vincular'}
            </button>
            <button type="button" className="boton" disabled={ocupado || !borrador.baseUrl} onClick={() => void probar()}>
              Probar conexión
            </button>
            <button type="button" className="boton" onClick={() => (setBorrador(null), setAviso(null))}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="boton" onClick={() => (setBorrador(VACIO), setAviso(null))}>
          Vincular un proyecto
        </button>
      )}
      <Mensaje aviso={aviso} />
    </section>
  )
}

// ── Cuentas ──

function Cuentas({ yo }: { yo: Usuario }) {
  const [cuentas, setCuentas] = useState<Usuario[] | null>(null)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [nueva, setNueva] = useState({ username: '', password: '', role: 'member' as Usuario['role'] })
  const [reponer, setReponer] = useState<{ id: string; password: string } | null>(null)

  const traer = async () => {
    try {
      setCuentas(await api<Usuario[]>('GET', '/users'))
    } catch (err) {
      setAviso({ ok: false, texto: mensajeDe(err) })
    }
  }
  useEffect(() => {
    void traer()
  }, [])

  const hacer = async (accion: () => Promise<unknown>, exito: string) => {
    setAviso(null)
    try {
      await accion()
      await traer()
      setAviso({ ok: true, texto: exito })
    } catch (err) {
      setAviso({ ok: false, texto: mensajeDe(err) })
    }
  }

  const crear = (e: FormEvent) => {
    e.preventDefault()
    void hacer(async () => {
      await api('POST', '/users', nueva)
      setNueva({ username: '', password: '', role: 'member' })
    }, `Cuenta ${nueva.username.trim().toLowerCase()} creada. Pasale la contraseña por un canal seguro.`)
  }

  return (
    <section className="bloque" aria-labelledby="ajustes-cuentas">
      <header>
        <h3 id="ajustes-cuentas">Cuentas</h3>
        <p>Las cuentas de equipo ven todos los proyectos. Las cuentas admin, además, vinculan proyectos y gestionan cuentas.</p>
      </header>

      {cuentas && (
        <div className="tabla-scroll">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Usuario</th>
                <th scope="col">Rol</th>
                <th scope="col">
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {cuentas.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.username}
                    {c.id === yo.id && <span className="etiqueta"> (vos)</span>}
                  </td>
                  <td>
                    <select
                      aria-label={`Rol de ${c.username}`}
                      value={c.role}
                      onChange={(e) => void hacer(() => api('PUT', `/users/${c.id}`, { role: e.target.value }), `${c.username} ahora es ${e.target.value === 'admin' ? 'admin' : 'de equipo'}.`)}
                    >
                      <option value="member">Equipo</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td className="celda-acciones">
                    {reponer?.id === c.id ? (
                      <form
                        className="en-linea"
                        onSubmit={(e) => {
                          e.preventDefault()
                          void hacer(async () => {
                            await api('PUT', `/users/${c.id}`, { password: reponer.password })
                            setReponer(null)
                          }, `Contraseña de ${c.username} cambiada. Sus sesiones abiertas se cerraron.`)
                        }}
                      >
                        <input
                          type="password"
                          autoComplete="new-password"
                          aria-label={`Contraseña nueva de ${c.username}`}
                          placeholder="Contraseña nueva"
                          minLength={8}
                          required
                          autoFocus
                          value={reponer.password}
                          onChange={(e) => setReponer({ id: c.id, password: e.target.value })}
                        />
                        <button type="submit" className="boton boton-chico boton-principal">
                          Guardar
                        </button>
                        <button type="button" className="boton boton-chico" onClick={() => setReponer(null)}>
                          Cancelar
                        </button>
                      </form>
                    ) : (
                      <>
                        {c.id !== yo.id && (
                          <button type="button" className="boton boton-chico" onClick={() => setReponer({ id: c.id, password: '' })}>
                            Cambiar contraseña
                          </button>
                        )}
                        <Quitar disabled={c.id === yo.id} title={c.id === yo.id ? 'No podés quitar tu propia cuenta' : undefined} onConfirmar={() => void hacer(() => api('DELETE', `/users/${c.id}`), `Se quitó la cuenta ${c.username}.`)} />
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className="formulario" onSubmit={crear}>
        <h4>Crear una cuenta</h4>
        <div className="formulario-fila">
          <label className="campo">
            <span>Usuario</span>
            <input required autoCapitalize="none" spellCheck={false} autoComplete="off" pattern="[A-Za-z0-9._\-]{3,32}" title="De 3 a 32 caracteres: letras, números, punto, guion o guion bajo" value={nueva.username} onChange={(e) => setNueva({ ...nueva, username: e.target.value })} />
          </label>
          <label className="campo">
            <span>Contraseña</span>
            <input required type="password" autoComplete="new-password" minLength={8} value={nueva.password} onChange={(e) => setNueva({ ...nueva, password: e.target.value })} />
          </label>
          <label className="campo">
            <span>Rol</span>
            <select value={nueva.role} onChange={(e) => setNueva({ ...nueva, role: e.target.value === 'admin' ? 'admin' : 'member' })}>
              <option value="member">Equipo</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
        <div className="formulario-acciones">
          <button type="submit" className="boton boton-principal">
            Crear cuenta
          </button>
        </div>
      </form>
      <Mensaje aviso={aviso} />
    </section>
  )
}

// ── Mi cuenta ──

function MiCuenta({ user }: { user: Usuario }) {
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [aviso, setAviso] = useState<Aviso>(null)

  const cambiar = async (e: FormEvent) => {
    e.preventDefault()
    setAviso(null)
    try {
      await api('POST', '/auth/password', { current: actual, next: nueva })
      setActual('')
      setNueva('')
      setAviso({ ok: true, texto: 'Contraseña cambiada. Las sesiones abiertas en otros dispositivos se cerraron.' })
    } catch (err) {
      setAviso({ ok: false, texto: mensajeDe(err) })
    }
  }

  return (
    <section className="bloque" aria-labelledby="ajustes-micuenta">
      <header>
        <h3 id="ajustes-micuenta">Mi cuenta</h3>
        <p>
          Entraste como <strong>{user.username}</strong> ({user.role === 'admin' ? 'admin' : 'equipo'}).
        </p>
      </header>
      <form className="formulario" onSubmit={cambiar}>
        <h4>Cambiar mi contraseña</h4>
        <div className="formulario-fila">
          <label className="campo">
            <span>Contraseña actual</span>
            <input required type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} />
          </label>
          <label className="campo">
            <span>Contraseña nueva</span>
            <input required type="password" autoComplete="new-password" minLength={8} value={nueva} onChange={(e) => setNueva(e.target.value)} />
            <small>Al menos 8 caracteres.</small>
          </label>
        </div>
        <div className="formulario-acciones">
          <button type="submit" className="boton boton-principal">
            Cambiar contraseña
          </button>
        </div>
      </form>
      <Mensaje aviso={aviso} />
    </section>
  )
}
