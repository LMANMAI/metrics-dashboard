/**
 * Colores de los gráficos, por el trabajo que hacen. Los valores (claro y oscuro) están en
 * styles.css como variables; acá solo se nombran los roles.
 *
 *  - SERIE: identidad (qué serie es). Ocho tonos en orden fijo, nunca generados ni ciclados:
 *    el orden es lo que los mantiene distinguibles con daltonismo.
 *  - ORDINAL: un solo tono de claro a oscuro, para cosas con orden (p50 → p95 → p99).
 *  - ESTADO: bien / aviso / serio / crítico. Reservados: una serie cualquiera no los usa, y
 *    siempre van con texto al lado, nunca solos.
 */

export const SERIE = [
  'var(--serie-1)',
  'var(--serie-2)',
  'var(--serie-3)',
  'var(--serie-4)',
  'var(--serie-5)',
  'var(--serie-6)',
  'var(--serie-7)',
  'var(--serie-8)',
] as const

/** Lo que no entra en los ocho tonos se pliega acá. */
export const OTROS = 'var(--serie-otros)'

export const ORDINAL = ['var(--ordinal-1)', 'var(--ordinal-2)', 'var(--ordinal-3)'] as const

export const ESTADO = {
  bien: 'var(--estado-bien)',
  aviso: 'var(--estado-aviso)',
  serio: 'var(--estado-serio)',
  critico: 'var(--estado-critico)',
} as const

const asignados = new Map<string, Map<string, string>>()

/**
 * El color de una entidad (un host, un tipo de error) dentro de un dominio. Se asigna la
 * primera vez que aparece y no cambia más: cambiar de rango o que otra serie desaparezca no
 * repinta a las que quedan. La novena entidad de un dominio ya no tiene tono propio.
 */
export function colorDe(dominio: string, clave: string): string {
  let mapa = asignados.get(dominio)
  if (!mapa) {
    mapa = new Map()
    asignados.set(dominio, mapa)
  }
  let color = mapa.get(clave)
  if (!color) {
    color = mapa.size < SERIE.length ? SERIE[mapa.size] : OTROS
    mapa.set(clave, color)
  }
  return color
}
