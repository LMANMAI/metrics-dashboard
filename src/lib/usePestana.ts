import { useEffect, useState } from 'react'

/**
 * La pestaña elegida vive en la URL (#api, #negocio…): se puede compartir el link, recargar
 * sin perderla y volver atrás con el navegador. Un # que no es pestaña (el «Saltar al
 * tablero», por ejemplo) no la cambia.
 */
export function usePestana<T extends string>(ids: readonly T[], inicial: T): T {
  const [pestana, setPestana] = useState<T>(() => deLaUrl(ids) ?? inicial)

  useEffect(() => {
    const alCambiar = () => {
      const nueva = deLaUrl(ids)
      if (!nueva) return
      setPestana(nueva)
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [ids])

  return pestana
}

function deLaUrl<T extends string>(ids: readonly T[]): T | null {
  const hash = window.location.hash.slice(1)
  return (ids as readonly string[]).includes(hash) ? (hash as T) : null
}
