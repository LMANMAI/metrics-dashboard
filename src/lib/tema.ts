import { useEffect, useState } from 'react'

export type Tema = 'light' | 'dark'

/** La misma clave que lee index.html antes de pintar. */
const CLAVE = 'monitor.tema'

function inicial(): Tema {
  try {
    const guardado = localStorage.getItem(CLAVE)
    if (guardado === 'light' || guardado === 'dark') return guardado
  } catch {
    // sin almacenamiento: se sigue al sistema
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** El tema elegido y cómo alternarlo; se recuerda en este navegador. */
export function useTema(): [Tema, () => void] {
  const [tema, setTema] = useState<Tema>(inicial)

  useEffect(() => {
    document.documentElement.dataset.theme = tema
  }, [tema])

  const cambiar = () => {
    const nuevo: Tema = tema === 'dark' ? 'light' : 'dark'
    setTema(nuevo)
    try {
      localStorage.setItem(CLAVE, nuevo)
    } catch {
      // sin almacenamiento el tema dura lo que la pestaña
    }
  }

  return [tema, cambiar]
}
