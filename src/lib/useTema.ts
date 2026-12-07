import { useEffect, useState } from 'react'

export type Tema = 'light' | 'dark'

/** La misma clave que lee index.html antes de pintar, para que no haya destello. */
const CLAVE_TEMA = 'ofertar-dashboard.tema'

/** index.html ya eligió el tema (el guardado o el del sistema) antes de pintar. */
function temaInicial(): Tema {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

/** Tema claro u oscuro. Solo se guarda si la persona lo cambia: si no, sigue al sistema. */
export function useTema(): [Tema, () => void] {
  const [tema, setTema] = useState<Tema>(temaInicial)

  useEffect(() => {
    document.documentElement.dataset.theme = tema
  }, [tema])

  const alternar = () => {
    const nuevo: Tema = tema === 'dark' ? 'light' : 'dark'
    setTema(nuevo)
    try {
      localStorage.setItem(CLAVE_TEMA, nuevo)
    } catch {
      // sin almacenamiento el tema dura lo que la pestaña
    }
  }

  return [tema, alternar]
}
