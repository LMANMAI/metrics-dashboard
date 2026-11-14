import type { ReactNode } from 'react'
import type { Tema } from '../lib/tema.ts'

/** La barra superior, igual en todas las pantallas: la marca y lo que cada una le agregue. */
export function Barra({ children }: { children?: ReactNode }) {
  return (
    <header className="barra">
      <h1>
        Monitor <span>de métricas</span>
      </h1>
      {children}
    </header>
  )
}

export function BotonTema({ tema, onCambiar }: { tema: Tema; onCambiar: () => void }) {
  return (
    <button type="button" onClick={onCambiar} aria-pressed={tema === 'dark'}>
      {tema === 'dark' ? 'Tema claro' : 'Tema oscuro'}
    </button>
  )
}
