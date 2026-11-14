import { resolve } from 'node:path'
import type { Opciones } from './app.ts'

/** Las opciones del servidor a partir de las variables de entorno (ver .env.example). */
export function opcionesDeEntorno(env: Record<string, string | undefined>): Opciones {
  const proxy = env.MONITOR_TRUST_PROXY
  return {
    dataFile: resolve(env.MONITOR_DATA_DIR || 'data', 'monitor.json'),
    secret: env.MONITOR_SECRET || undefined,
    admin: {
      username: env.MONITOR_ADMIN_USER || undefined,
      password: env.MONITOR_ADMIN_PASSWORD || undefined,
      reset: env.MONITOR_ADMIN_RESET === 'true',
    },
    trustProxy: !proxy || proxy === 'false' || proxy === '0' ? false : proxy === 'true' ? true : Number(proxy) || 1,
  }
}
