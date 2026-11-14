import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import { createApp } from './server/app.ts'
import { opcionesDeEntorno } from './server/env.ts'

/**
 * En desarrollo, la API del monitor (/api) corre dentro del servidor de Vite: un solo
 * proceso y un solo puerto. En producción la sirve server/index.ts junto con dist/.
 */
function apiDelMonitor(env: Record<string, string | undefined>): Plugin {
  return {
    name: 'monitor-api',
    apply: 'serve',
    configureServer(server) {
      // Vitest también levanta un servidor de Vite: ahí no hace falta la API ni su archivo de datos.
      if (process.env.VITEST) return
      const { app } = createApp(opcionesDeEntorno(env))
      server.middlewares.use(app)
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') }
  return {
    plugins: [react(), apiDelMonitor(env)],
    server: { port: 5173 },
  }
})
