import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import { createApp } from './app.ts'
import { opcionesDeEntorno } from './env.ts'

/**
 * Producción: un solo proceso sirve la API y el sitio ya compilado (dist/).
 * En desarrollo no se usa: Vite monta la misma API (ver vite.config.ts).
 */

const { app } = createApp(opcionesDeEntorno(process.env))

const sitio = resolve(import.meta.dirname, '../dist')
if (!existsSync(resolve(sitio, 'index.html'))) {
  console.error(`No está el sitio compilado en ${sitio}. Corré "npm run build" antes de "npm start".`)
  process.exit(1)
}

// Los archivos con hash en el nombre no cambian nunca; index.html se revalida siempre.
app.use('/assets', express.static(resolve(sitio, 'assets'), { immutable: true, maxAge: '1y' }), (_req, res) => void res.status(404).end())
app.use(express.static(sitio, { index: false }))
app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return void res.status(404).end()
  res.set('Cache-Control', 'no-cache').sendFile(resolve(sitio, 'index.html'))
})

// Nada de lo que falle acá le cuenta al visitante rutas ni detalles del servidor.
const errores: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err)
  res.status(500).end()
}
app.use(errores)

const puerto = Number(process.env.PORT) || 8787
app.listen(puerto, () => {
  console.log(`Monitor de métricas escuchando en http://localhost:${puerto}`)
})
