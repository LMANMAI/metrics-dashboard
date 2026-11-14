import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Barra } from './components/Barra.tsx'
import { api, mensajeDe } from './lib/session.ts'
import type { Usuario } from './lib/types.ts'

type Props = {
  onEntrar: (user: Usuario) => void
  onDemo: () => void
  /** Botones de la barra (el de tema). */
  derecha: ReactNode
}

export function Login({ onEntrar, onDemo, derecha }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const entrar = async (e: FormEvent) => {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      const { user } = await api<{ user: Usuario }>('POST', '/auth/login', { username, password })
      onEntrar(user)
    } catch (err) {
      setError(mensajeDe(err))
      setEnviando(false)
    }
  }

  return (
    <div className="app">
      <Barra>
        <div className="barra-acciones">{derecha}</div>
      </Barra>
      <main className="acceso">
        <form className="acceso-tarjeta" onSubmit={entrar}>
          <h2>Iniciar sesión</h2>
          <p>Entrá con tu cuenta del monitor para ver las métricas de los proyectos vinculados.</p>

          <label className="campo">
            <span>Usuario</span>
            <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="campo">
            <span>Contraseña</span>
            <input name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>

          {error && (
            <p className="mensaje mensaje-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="boton boton-principal" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
          <button type="button" className="boton-enlace" onClick={onDemo}>
            Ver una demo con datos de ejemplo
          </button>
        </form>
      </main>
    </div>
  )
}
