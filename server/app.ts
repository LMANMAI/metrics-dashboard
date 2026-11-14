import { randomBytes } from 'node:crypto'
import express from 'express'
import type { ErrorRequestHandler, Express, Request, RequestHandler, Response } from 'express'
import { SESION_SEGUNDOS, firmarSesion, hashPassword, leerSesion, passwordOk } from './auth.ts'
import { Store, nuevoId } from './store.ts'
import type { Project, Role, User } from './store.ts'

/**
 * La API del monitor (todo bajo /api):
 *
 *  - /api/auth/**      entrar, salir, quién soy, cambiar mi contraseña
 *  - /api/projects/**  proyectos vinculados (los ve cualquier cuenta; los gestiona un admin)
 *  - /api/users/**     cuentas (solo admin)
 *  - /api/projects/:id/telemetry/{status,metrics,series,errors}
 *                      reenvía el pedido al backend del proyecto, con su clave de lectura
 *
 * El navegador nunca le habla al backend de un proyecto ni conoce su clave: pasa siempre
 * por acá, con la sesión del monitor.
 */

export type Opciones = {
  /** Archivo JSON con cuentas y proyectos; null lo deja en memoria. */
  dataFile: string | null
  /** Secreto para firmar sesiones; sin definir, se genera y se guarda en el archivo. */
  secret?: string
  /** Cuenta admin que se crea si todavía no hay ninguna cuenta. */
  admin?: { username?: string; password?: string; reset?: boolean }
  /** Hay un proxy adelante (Easypanel, nginx): confiar en X-Forwarded-*. */
  trustProxy?: boolean | number
  fetch?: typeof fetch
  log?: (mensaje: string) => void
}

const COOKIE = 'monitor_sesion'
const USUARIO = /^[a-z0-9._-]{3,32}$/
const RECURSOS = new Set(['status', 'metrics', 'series', 'errors'])
const ESPERA_PROYECTO_MS = 15_000

const INTENTOS_MAX = 8
const INTENTOS_VENTANA_MS = 15 * 60_000

/** Para gastar el mismo tiempo cuando el usuario no existe que cuando la contraseña está mal. */
const SEÑUELO = hashPassword('no-es-la-contraseña-de-nadie')

type Fallo = { error: string; message: string }
const fallo = (res: Response, status: number, error: string, message: string): void => {
  res.status(status).json({ error, message } satisfies Fallo)
}

const texto = (valor: unknown, max: number): string | null => {
  if (typeof valor !== 'string') return null
  const limpio = valor.trim()
  return limpio.length > 0 && limpio.length <= max ? limpio : null
}

const contraseñaValida = (valor: unknown): valor is string => typeof valor === 'string' && valor.length >= 8 && valor.length <= 200

/** La raíz del backend de un proyecto: http(s), sin credenciales, sin query y sin barra final. */
export function urlBase(valor: unknown): string | null {
  const crudo = texto(valor, 300)
  if (!crudo) return null
  try {
    const u = new URL(crudo)
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password) return null
    return (u.origin + u.pathname).replace(/\/+$/, '')
  } catch {
    return null
  }
}

const cuenta = (u: User) => ({ id: u.id, username: u.username, role: u.role, createdAt: u.createdAt })
const proyecto = (p: Project) => ({ id: p.id, name: p.name, baseUrl: p.baseUrl, hasKey: p.key !== null, createdAt: p.createdAt })

type Respuesta = { ok: true; json: unknown } | { ok: false; status: number; error: string; message: string }

export function createApp(op: Opciones): { app: Express; store: Store } {
  const store = new Store(op.dataFile, op.secret)
  const pedir = op.fetch ?? fetch
  const log = op.log ?? ((m: string) => console.log(m))

  sembrarAdmin(store, op.admin, log)

  const app = express()
  app.disable('x-powered-by')
  if (op.trustProxy) app.set('trust proxy', op.trustProxy)

  const api = express.Router()
  api.use(express.json({ limit: '50kb' }))

  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  // Los pedidos que cambian algo tienen que salir de la propia página del monitor.
  api.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next()
    const origen = req.get('origin')
    if (origen) {
      let host: string | null = null
      try {
        host = new URL(origen).host
      } catch {
        // origen ilegible: se rechaza abajo
      }
      const propios = [req.get('host'), op.trustProxy ? req.get('x-forwarded-host') : undefined]
      if (!host || !propios.includes(host)) return fallo(res, 403, 'origen', 'Pedido desde otro sitio.')
    }
    next()
  })

  // ── Sesión ──

  const abrirSesion = (req: Request, res: Response, user: User): void => {
    const vence = Math.floor(Date.now() / 1000) + SESION_SEGUNDOS
    res.cookie(COOKIE, firmarSesion({ u: user.id, v: user.tokenVersion, e: vence }, store.data.secret), {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      path: '/',
      maxAge: SESION_SEGUNDOS * 1000,
    })
  }

  const usuarioDe = (req: Request): User | null => {
    const sesion = leerSesion(leerCookie(req, COOKIE), store.data.secret)
    if (!sesion) return null
    const user = store.userById(sesion.u)
    return user && user.tokenVersion === sesion.v ? user : null
  }

  const conSesion: RequestHandler = (req, res, next) => {
    const user = usuarioDe(req)
    if (!user) return fallo(res, 401, 'sin_sesion', 'Tenés que iniciar sesión.')
    res.locals.user = user
    next()
  }

  const soloAdmin: RequestHandler = (_req, res, next) => {
    if ((res.locals.user as User).role !== 'admin') return fallo(res, 403, 'solo_admin', 'Eso lo puede hacer solo una cuenta admin.')
    next()
  }

  const intentos = new Map<string, { n: number; desde: number }>()

  api.post('/auth/login', (req, res) => {
    const username = texto(req.body?.username, 64)?.toLowerCase() ?? ''
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : ''
    const clave = `${req.ip}|${username}`
    const ahora = Date.now()

    const previo = intentos.get(clave)
    if (previo && ahora - previo.desde > INTENTOS_VENTANA_MS) intentos.delete(clave)
    const actual = intentos.get(clave)
    if (actual && actual.n >= INTENTOS_MAX) {
      res.set('Retry-After', String(Math.ceil((INTENTOS_VENTANA_MS - (ahora - actual.desde)) / 1000)))
      return fallo(res, 429, 'demasiados_intentos', 'Demasiados intentos fallidos. Probá de nuevo en unos minutos.')
    }

    const user = store.userByName(username)
    const ok = user ? passwordOk(password, user.salt, user.hash) : (passwordOk(password, SEÑUELO.salt, SEÑUELO.hash), false)
    if (!user || !ok) {
      if (intentos.size > 5000) intentos.clear()
      intentos.set(clave, { n: (actual?.n ?? 0) + 1, desde: actual?.desde ?? ahora })
      return fallo(res, 401, 'credenciales', 'Usuario o contraseña incorrectos.')
    }
    intentos.delete(clave)
    abrirSesion(req, res, user)
    res.json({ user: cuenta(user) })
  })

  api.post('/auth/logout', (_req, res) => {
    res.clearCookie(COOKIE, { path: '/' })
    res.status(204).end()
  })

  api.get('/auth/me', conSesion, (_req, res) => {
    res.json({ user: cuenta(res.locals.user as User) })
  })

  api.post('/auth/password', conSesion, (req, res) => {
    const user = res.locals.user as User
    if (typeof req.body?.current !== 'string' || !passwordOk(req.body.current, user.salt, user.hash)) {
      return fallo(res, 400, 'contraseña_actual', 'La contraseña actual no es correcta.')
    }
    if (!contraseñaValida(req.body?.next)) return fallo(res, 400, 'contraseña', 'La contraseña nueva tiene que tener al menos 8 caracteres.')
    Object.assign(user, hashPassword(req.body.next))
    user.tokenVersion++
    store.save()
    // Las otras sesiones de esta cuenta dejan de valer; esta sigue.
    abrirSesion(req, res, user)
    res.status(204).end()
  })

  // ── Proyectos ──

  const pedirAlProyecto = async (baseUrl: string, key: string | null, recurso: string, query: string): Promise<Respuesta> => {
    let res: globalThis.Response
    try {
      res = await pedir(`${baseUrl}/telemetry/${recurso}${query}`, {
        headers: { Accept: 'application/json', ...(key ? { 'X-Monitor-Key': key } : {}) },
        signal: AbortSignal.timeout(ESPERA_PROYECTO_MS),
      })
    } catch (e) {
      const tardo = e instanceof Error && e.name === 'TimeoutError'
      return tardo
        ? { ok: false, status: 504, error: 'proyecto_lento', message: 'El backend del proyecto no respondió a tiempo.' }
        : { ok: false, status: 502, error: 'proyecto_inalcanzable', message: 'No se pudo conectar con el backend del proyecto.' }
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: 502, error: 'proyecto_clave', message: `El backend del proyecto rechazó la clave de lectura (respondió ${res.status}).` }
    }
    if (res.status === 404) {
      return { ok: false, status: 502, error: 'proyecto_sin_endpoint', message: `El backend del proyecto no tiene /telemetry/${recurso}.` }
    }
    if (!res.ok) {
      return { ok: false, status: 502, error: 'proyecto_error', message: `El backend del proyecto respondió ${res.status}.` }
    }
    try {
      return { ok: true, json: await res.json() }
    } catch {
      return { ok: false, status: 502, error: 'proyecto_no_json', message: 'Lo que responde en esa URL no es JSON: no parece el backend del proyecto.' }
    }
  }

  api.get('/projects', conSesion, (_req, res) => {
    res.json(store.data.projects.map(proyecto))
  })

  api.post('/projects', conSesion, soloAdmin, (req, res) => {
    const name = texto(req.body?.name, 60)
    const baseUrl = urlBase(req.body?.baseUrl)
    if (!name) return fallo(res, 400, 'nombre', 'Poné un nombre de hasta 60 caracteres.')
    if (!baseUrl) return fallo(res, 400, 'url', 'La URL tiene que empezar con http:// o https://.')
    const nuevo: Project = { id: nuevoId(), name, baseUrl, key: texto(req.body?.key, 200), createdAt: Date.now() }
    store.data.projects.push(nuevo)
    store.save()
    res.status(201).json(proyecto(nuevo))
  })

  // Prueba una URL y una clave antes de guardarlas (o las guardadas, si se pasa el id).
  api.post('/projects/test', conSesion, soloAdmin, async (req, res) => {
    const guardado = typeof req.body?.id === 'string' ? store.projectById(req.body.id) : undefined
    const baseUrl = urlBase(req.body?.baseUrl) ?? guardado?.baseUrl
    if (!baseUrl) return fallo(res, 400, 'url', 'La URL tiene que empezar con http:// o https://.')
    const key = req.body?.key === undefined ? (guardado?.key ?? null) : texto(req.body.key, 200)
    const r = await pedirAlProyecto(baseUrl, key, 'status', '')
    if (!r.ok) return void res.json({ ok: false, message: r.message })
    const estado = r.json as { serverTime?: unknown } | null
    if (!estado || typeof estado.serverTime !== 'number') {
      return void res.json({ ok: false, message: 'Respondió, pero no con el formato de /telemetry/status.' })
    }
    res.json({ ok: true, message: 'Conecta y responde con el formato esperado.' })
  })

  api.put('/projects/:id', conSesion, soloAdmin, (req, res) => {
    const p = store.projectById(String(req.params.id))
    if (!p) return fallo(res, 404, 'no_existe', 'Ese proyecto ya no existe.')
    if (req.body?.name !== undefined) {
      const name = texto(req.body.name, 60)
      if (!name) return fallo(res, 400, 'nombre', 'Poné un nombre de hasta 60 caracteres.')
      p.name = name
    }
    if (req.body?.baseUrl !== undefined) {
      const baseUrl = urlBase(req.body.baseUrl)
      if (!baseUrl) return fallo(res, 400, 'url', 'La URL tiene que empezar con http:// o https://.')
      p.baseUrl = baseUrl
    }
    // Sin el campo, la clave queda como está; vacío o null la quita.
    if (req.body?.key !== undefined) p.key = texto(req.body.key, 200)
    store.save()
    res.json(proyecto(p))
  })

  api.delete('/projects/:id', conSesion, soloAdmin, (req, res) => {
    const i = store.data.projects.findIndex((p) => p.id === req.params.id)
    if (i < 0) return fallo(res, 404, 'no_existe', 'Ese proyecto ya no existe.')
    store.data.projects.splice(i, 1)
    store.save()
    res.status(204).end()
  })

  api.get('/projects/:id/telemetry/:recurso', conSesion, async (req, res) => {
    const p = store.projectById(String(req.params.id))
    if (!p) return fallo(res, 404, 'no_existe', 'Ese proyecto ya no existe.')
    const recurso = String(req.params.recurso)
    if (!RECURSOS.has(recurso)) return fallo(res, 404, 'recurso', 'Ese recurso no es parte del contrato.')
    const corte = req.originalUrl.indexOf('?')
    const r = await pedirAlProyecto(p.baseUrl, p.key, recurso, corte < 0 ? '' : req.originalUrl.slice(corte))
    if (!r.ok) return fallo(res, r.status, r.error, r.message)
    res.json(r.json)
  })

  // ── Cuentas ──

  api.get('/users', conSesion, soloAdmin, (_req, res) => {
    res.json(store.data.users.map(cuenta))
  })

  api.post('/users', conSesion, soloAdmin, (req, res) => {
    const username = texto(req.body?.username, 64)?.toLowerCase()
    if (!username || !USUARIO.test(username)) {
      return fallo(res, 400, 'usuario', 'El usuario lleva de 3 a 32 caracteres: letras, números, punto, guion o guion bajo.')
    }
    if (store.userByName(username)) return fallo(res, 409, 'usuario_existe', 'Ya hay una cuenta con ese usuario.')
    if (!contraseñaValida(req.body?.password)) return fallo(res, 400, 'contraseña', 'La contraseña tiene que tener al menos 8 caracteres.')
    const role: Role = req.body?.role === 'admin' ? 'admin' : 'member'
    const nuevo: User = { id: nuevoId(), username, role, ...hashPassword(req.body.password), tokenVersion: 0, createdAt: Date.now() }
    store.data.users.push(nuevo)
    store.save()
    res.status(201).json(cuenta(nuevo))
  })

  api.put('/users/:id', conSesion, soloAdmin, (req, res) => {
    const u = store.userById(String(req.params.id))
    if (!u) return fallo(res, 404, 'no_existe', 'Esa cuenta ya no existe.')
    if (req.body?.role !== undefined) {
      const role: Role = req.body.role === 'admin' ? 'admin' : 'member'
      if (u.role === 'admin' && role !== 'admin' && store.admins() === 1) {
        return fallo(res, 409, 'ultimo_admin', 'Tiene que quedar al menos una cuenta admin.')
      }
      u.role = role
    }
    if (req.body?.password !== undefined) {
      if (!contraseñaValida(req.body.password)) return fallo(res, 400, 'contraseña', 'La contraseña tiene que tener al menos 8 caracteres.')
      Object.assign(u, hashPassword(req.body.password))
      u.tokenVersion++
    }
    store.save()
    res.json(cuenta(u))
  })

  api.delete('/users/:id', conSesion, soloAdmin, (req, res) => {
    const u = store.userById(String(req.params.id))
    if (!u) return fallo(res, 404, 'no_existe', 'Esa cuenta ya no existe.')
    if (u.id === (res.locals.user as User).id) return fallo(res, 409, 'uno_mismo', 'No podés quitar tu propia cuenta.')
    if (u.role === 'admin' && store.admins() === 1) return fallo(res, 409, 'ultimo_admin', 'Tiene que quedar al menos una cuenta admin.')
    store.data.users.splice(store.data.users.indexOf(u), 1)
    store.save()
    res.status(204).end()
  })

  api.use((_req, res) => fallo(res, 404, 'no_existe', 'Esa ruta no existe.'))

  const errores: ErrorRequestHandler = (err, _req, res, _next) => {
    if ((err as { type?: string }).type === 'entity.parse.failed') return fallo(res, 400, 'json', 'El cuerpo del pedido no es JSON válido.')
    if ((err as { type?: string }).type === 'entity.too.large') return fallo(res, 413, 'grande', 'El pedido es demasiado grande.')
    log(`Error en la API: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`)
    fallo(res, 500, 'interno', 'Algo falló en el servidor del monitor.')
  }
  api.use(errores)

  app.use('/api', api)
  return { app, store }
}

function leerCookie(req: Request, nombre: string): string | undefined {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const igual = parte.indexOf('=')
    if (igual > 0 && parte.slice(0, igual).trim() === nombre) return decodeURIComponent(parte.slice(igual + 1).trim())
  }
  return undefined
}

/** La primera cuenta: sin ella nadie podría entrar a crear las demás. */
function sembrarAdmin(store: Store, admin: Opciones['admin'], log: (m: string) => void): void {
  const username = (admin?.username ?? 'admin').trim().toLowerCase()
  const existente = store.userByName(username)
  const hayQueCrear = store.data.users.length === 0
  const hayQueReponer = Boolean(admin?.reset) && Boolean(admin?.password)
  if (!hayQueCrear && !hayQueReponer) return

  if (!USUARIO.test(username)) throw new Error(`MONITOR_ADMIN_USER inválido: "${username}"`)
  if (admin?.password !== undefined && !contraseñaValida(admin.password)) {
    throw new Error('MONITOR_ADMIN_PASSWORD tiene que tener al menos 8 caracteres')
  }
  const generada = admin?.password === undefined
  const password = admin?.password ?? randomBytes(9).toString('base64url')

  if (existente) {
    Object.assign(existente, hashPassword(password))
    existente.role = 'admin'
    existente.tokenVersion++
    log(`Contraseña de la cuenta admin "${username}" repuesta desde MONITOR_ADMIN_PASSWORD.`)
  } else {
    store.data.users.push({ id: nuevoId(), username, role: 'admin', ...hashPassword(password), tokenVersion: 0, createdAt: Date.now() })
    log(
      generada
        ? `Cuenta admin creada. Usuario: ${username}  Contraseña: ${password}  (cambiala al entrar; no se vuelve a mostrar)`
        : `Cuenta admin "${username}" creada con la contraseña de MONITOR_ADMIN_PASSWORD.`,
    )
  }
  store.save()
}
