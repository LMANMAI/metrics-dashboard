import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp, urlBase } from './app.ts'

/** Un backend de proyecto de mentira: anota lo que le piden y responde como el contrato. */
const pedidos: { url: string; clave: string | undefined }[] = []
let proyecto: Server
let monitor: Server
let base = ''
let urlProyecto = ''

const escuchar = (s: Server) => new Promise<number>((ok) => s.listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port)))

beforeAll(async () => {
  proyecto = createServer((req, res) => {
    const clave = req.headers['x-monitor-key'] as string | undefined
    pedidos.push({ url: req.url ?? '', clave })
    res.setHeader('Content-Type', 'application/json')
    if (req.url?.startsWith('/protegido/') && clave !== 'secreta') {
      res.statusCode = 401
      return void res.end('{}')
    }
    if (req.url?.endsWith('/telemetry/status')) return void res.end(JSON.stringify({ serverTime: 1000, uptimeSeconds: 5, lastSampleTs: null, retentionDays: 14, enabled: true }))
    if (req.url?.includes('/telemetry/series')) return void res.end(JSON.stringify({ from: 0, to: 60, step: 60, series: [] }))
    res.statusCode = 404
    res.end('{}')
  })
  urlProyecto = `http://127.0.0.1:${await escuchar(proyecto)}`

  const { app } = createApp({ dataFile: null, admin: { username: 'admin', password: 'clave-de-admin' }, log: () => {} })
  monitor = createServer(app)
  base = `http://127.0.0.1:${await escuchar(monitor)}`
})

afterAll(() => {
  proyecto.close()
  monitor.close()
})

type Resultado = { status: number; json: any; cookie: string | null }

async function pedir(metodo: string, ruta: string, cuerpo?: unknown, cookie?: string | null, extra?: Record<string, string>): Promise<Resultado> {
  const res = await fetch(`${base}/api${ruta}`, {
    method: metodo,
    headers: { ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...extra },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const texto = await res.text()
  const puesta = res.headers.get('set-cookie')
  return { status: res.status, json: texto ? JSON.parse(texto) : null, cookie: puesta ? puesta.split(';')[0] : null }
}

async function entrar(username: string, password: string): Promise<string> {
  const r = await pedir('POST', '/auth/login', { username, password })
  expect(r.status).toBe(200)
  return r.cookie!
}

describe('sesión', () => {
  it('sin sesión no se ve nada', async () => {
    expect((await pedir('GET', '/projects')).status).toBe(401)
    expect((await pedir('GET', '/users')).status).toBe(401)
    expect((await pedir('GET', '/projects/x/telemetry/status')).status).toBe(401)
    expect((await pedir('GET', '/auth/me')).status).toBe(401)
  })

  it('rechaza una contraseña incorrecta y un usuario que no existe con el mismo mensaje', async () => {
    const mala = await pedir('POST', '/auth/login', { username: 'admin', password: 'no-es-esta' })
    const nadie = await pedir('POST', '/auth/login', { username: 'fantasma', password: 'no-es-esta' })
    expect(mala.status).toBe(401)
    expect(nadie.status).toBe(401)
    expect(mala.json.message).toBe(nadie.json.message)
    expect(mala.cookie).toBeNull()
  })

  it('con la contraseña correcta abre una sesión que no se puede leer desde JavaScript', async () => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Admin', password: 'clave-de-admin' }),
    })
    expect(res.status).toBe(200)
    const cookie = res.headers.get('set-cookie')!
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    const yo = await pedir('GET', '/auth/me', undefined, cookie.split(';')[0])
    expect(yo.json.user).toMatchObject({ username: 'admin', role: 'admin' })
    expect(JSON.stringify(yo.json)).not.toMatch(/hash|salt/)
  })

  it('una cookie adulterada no vale', async () => {
    const cookie = await entrar('admin', 'clave-de-admin')
    const [nombre, valor] = cookie.split('=')
    const [cuerpo, firma] = valor.split('.')
    const otro = Buffer.from(JSON.stringify({ u: 'otro', v: 0, e: 9_999_999_999 })).toString('base64url')
    expect((await pedir('GET', '/auth/me', undefined, `${nombre}=${otro}.${firma}`)).status).toBe(401)
    expect((await pedir('GET', '/auth/me', undefined, `${nombre}=${cuerpo}.AAAA`)).status).toBe(401)
  })

  it('frena los intentos repetidos sobre una cuenta', async () => {
    let ultimo = 0
    for (let i = 0; i < 10; i++) ultimo = (await pedir('POST', '/auth/login', { username: 'victima', password: `intento-${i}` })).status
    expect(ultimo).toBe(429)
  })

  it('no acepta cambios pedidos desde otro sitio', async () => {
    const cookie = await entrar('admin', 'clave-de-admin')
    const r = await pedir('POST', '/projects', { name: 'X', baseUrl: urlProyecto }, cookie, { Origin: 'https://otro-sitio.example' })
    expect(r.status).toBe(403)
  })
})

describe('cuentas', () => {
  it('un admin crea cuentas de equipo, que no pueden gestionar nada', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    const alta = await pedir('POST', '/users', { username: 'Lucas', password: 'clave-de-lucas', role: 'member' }, admin)
    expect(alta.status).toBe(201)
    expect(alta.json).toMatchObject({ username: 'lucas', role: 'member' })
    expect((await pedir('POST', '/users', { username: 'lucas', password: 'otra-clave-1' }, admin)).status).toBe(409)
    expect((await pedir('POST', '/users', { username: 'corta', password: '123' }, admin)).status).toBe(400)

    const lucas = await entrar('lucas', 'clave-de-lucas')
    expect((await pedir('GET', '/users', undefined, lucas)).status).toBe(403)
    expect((await pedir('POST', '/projects', { name: 'X', baseUrl: urlProyecto }, lucas)).status).toBe(403)
    expect((await pedir('GET', '/projects', undefined, lucas)).status).toBe(200)
  })

  it('siempre queda un admin y nadie se quita a sí mismo', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    const yo = (await pedir('GET', '/auth/me', undefined, admin)).json.user
    expect((await pedir('PUT', `/users/${yo.id}`, { role: 'member' }, admin)).status).toBe(409)
    expect((await pedir('DELETE', `/users/${yo.id}`, undefined, admin)).status).toBe(409)
  })

  it('cambiar la contraseña cierra las otras sesiones de esa cuenta', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    await pedir('POST', '/users', { username: 'ana', password: 'clave-de-ana-1' }, admin)
    const vieja = await entrar('ana', 'clave-de-ana-1')
    const otra = await entrar('ana', 'clave-de-ana-1')

    expect((await pedir('POST', '/auth/password', { current: 'incorrecta', next: 'clave-de-ana-2' }, otra)).status).toBe(400)
    const cambio = await pedir('POST', '/auth/password', { current: 'clave-de-ana-1', next: 'clave-de-ana-2' }, otra)
    expect(cambio.status).toBe(204)

    expect((await pedir('GET', '/auth/me', undefined, vieja)).status).toBe(401)
    expect((await pedir('GET', '/auth/me', undefined, cambio.cookie)).status).toBe(200)
    expect((await pedir('POST', '/auth/login', { username: 'ana', password: 'clave-de-ana-1' })).status).toBe(401)
    await entrar('ana', 'clave-de-ana-2')
  })
})

describe('proyectos', () => {
  it('reenvía los pedidos al backend del proyecto, con su clave, y nunca la devuelve', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    const alta = await pedir('POST', '/projects', { name: 'Protegido', baseUrl: `${urlProyecto}/protegido/`, key: 'secreta' }, admin)
    expect(alta.status).toBe(201)
    expect(alta.json).toMatchObject({ name: 'Protegido', baseUrl: `${urlProyecto}/protegido`, hasKey: true })
    expect(JSON.stringify(alta.json)).not.toContain('secreta')
    expect(JSON.stringify((await pedir('GET', '/projects', undefined, admin)).json)).not.toContain('secreta')

    pedidos.length = 0
    const series = await pedir('GET', `/projects/${alta.json.id}/telemetry/series?name=a.b&name=c&from=1&to=2`, undefined, admin)
    expect(series.status).toBe(200)
    expect(series.json).toMatchObject({ step: 60 })
    expect(pedidos).toEqual([{ url: '/protegido/telemetry/series?name=a.b&name=c&from=1&to=2', clave: 'secreta' }])
  })

  it('explica por qué un proyecto no responde, sin confundirlo con una sesión vencida', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    const malaClave = (await pedir('POST', '/projects', { name: 'Mala clave', baseUrl: `${urlProyecto}/protegido`, key: 'otra' }, admin)).json
    const caido = (await pedir('POST', '/projects', { name: 'Caído', baseUrl: 'http://127.0.0.1:9' }, admin)).json
    const abierto = (await pedir('POST', '/projects', { name: 'Abierto', baseUrl: urlProyecto }, admin)).json

    const a = await pedir('GET', `/projects/${malaClave.id}/telemetry/status`, undefined, admin)
    expect([a.status, a.json.error]).toEqual([502, 'proyecto_clave'])
    const b = await pedir('GET', `/projects/${caido.id}/telemetry/status`, undefined, admin)
    expect([b.status, b.json.error]).toEqual([502, 'proyecto_inalcanzable'])
    const c = await pedir('GET', `/projects/${abierto.id}/telemetry/errors`, undefined, admin)
    expect([c.status, c.json.error]).toEqual([502, 'proyecto_sin_endpoint'])
    expect((await pedir('GET', `/projects/${abierto.id}/telemetry/status`, undefined, admin)).status).toBe(200)
  })

  it('solo reenvía los recursos del contrato', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    const p = (await pedir('POST', '/projects', { name: 'Otro', baseUrl: urlProyecto }, admin)).json
    pedidos.length = 0
    expect((await pedir('GET', `/projects/${p.id}/telemetry/events`, undefined, admin)).status).toBe(404)
    expect((await pedir('GET', `/projects/${p.id}/telemetry/..%2Factuator`, undefined, admin)).status).toBe(404)
    expect(pedidos).toEqual([])
  })

  it('prueba la conexión antes de guardar y con la clave ya guardada', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    expect((await pedir('POST', '/projects/test', { baseUrl: urlProyecto }, admin)).json.ok).toBe(true)
    expect((await pedir('POST', '/projects/test', { baseUrl: `${urlProyecto}/protegido` }, admin)).json.ok).toBe(false)
    const p = (await pedir('POST', '/projects', { name: 'Con clave', baseUrl: `${urlProyecto}/protegido`, key: 'secreta' }, admin)).json
    expect((await pedir('POST', '/projects/test', { id: p.id, baseUrl: `${urlProyecto}/protegido` }, admin)).json.ok).toBe(true)
  })

  it('editar sin tocar la clave la conserva; mandarla en null la quita', async () => {
    const admin = await entrar('admin', 'clave-de-admin')
    const p = (await pedir('POST', '/projects', { name: 'Editable', baseUrl: urlProyecto, key: 'secreta' }, admin)).json
    expect((await pedir('PUT', `/projects/${p.id}`, { name: 'Renombrado' }, admin)).json).toMatchObject({ name: 'Renombrado', hasKey: true })
    expect((await pedir('PUT', `/projects/${p.id}`, { key: null }, admin)).json.hasKey).toBe(false)
    expect((await pedir('PUT', `/projects/${p.id}`, { baseUrl: 'ftp://nada' }, admin)).status).toBe(400)
    expect((await pedir('DELETE', `/projects/${p.id}`, undefined, admin)).status).toBe(204)
    expect((await pedir('GET', `/projects/${p.id}/telemetry/status`, undefined, admin)).status).toBe(404)
  })
})

describe('urlBase', () => {
  it('normaliza y rechaza lo que no es una URL http', () => {
    expect(urlBase(' https://api.ejemplo.com/ ')).toBe('https://api.ejemplo.com')
    expect(urlBase('http://localhost:8080/api/?x=1#y')).toBe('http://localhost:8080/api')
    expect(urlBase('https://user:pass@api.ejemplo.com')).toBeNull()
    expect(urlBase('javascript:alert(1)')).toBeNull()
    expect(urlBase('api.ejemplo.com')).toBeNull()
    expect(urlBase(42)).toBeNull()
  })
})
