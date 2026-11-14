import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

/** Contraseñas con scrypt y sesiones firmadas con HMAC: todo con lo que trae Node. */

export const SESION_SEGUNDOS = 7 * 86_400

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')): { salt: string; hash: string } {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') }
}

export function passwordOk(password: string, salt: string, hash: string): boolean {
  const esperado = Buffer.from(hash, 'hex')
  const recibido = scryptSync(password, salt, 64)
  return esperado.length === recibido.length && timingSafeEqual(esperado, recibido)
}

export type Sesion = {
  /** Id del usuario. */
  u: string
  /** tokenVersion del usuario cuando se emitió. */
  v: number
  /** Vence (epoch en segundos). */
  e: number
}

const firma = (texto: string, secret: string): Buffer => createHmac('sha256', secret).update(texto).digest()

export function firmarSesion(sesion: Sesion, secret: string): string {
  const cuerpo = Buffer.from(JSON.stringify(sesion)).toString('base64url')
  return `${cuerpo}.${firma(cuerpo, secret).toString('base64url')}`
}

/** La sesión si la firma es válida y no venció; si no, null. */
export function leerSesion(token: string | undefined, secret: string, ahora = Date.now() / 1000): Sesion | null {
  if (!token) return null
  const punto = token.indexOf('.')
  if (punto < 1) return null
  const cuerpo = token.slice(0, punto)
  const recibida = Buffer.from(token.slice(punto + 1), 'base64url')
  const esperada = firma(cuerpo, secret)
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return null
  try {
    const sesion = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8')) as Sesion
    if (typeof sesion.u !== 'string' || typeof sesion.v !== 'number' || typeof sesion.e !== 'number') return null
    return sesion.e > ahora ? sesion : null
  } catch {
    return null
  }
}
