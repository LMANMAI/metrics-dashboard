import type { AppError, Kind, Point, Range, Series, Snapshot } from './types.ts'

/**
 * Datos de ejemplo con la misma forma que devuelve el backend, para ver el tablero sin
 * tenerlo corriendo. No son métricas reales: el tablero lo avisa mientras se muestran.
 *
 * Todo sale de funciones del tiempo (más un ruido determinístico), así que un mismo momento
 * da siempre los mismos valores y los gráficos no "bailan" entre un refresco y otro.
 */

type Intervalo = { t: number; minutos: number }

/** Ruido determinístico en [0, 1) a partir de una clave y un instante. */
function ruido(clave: string, t: number): number {
  let h = 2166136261 ^ t
  for (let i = 0; i < clave.length; i++) {
    h ^= clave.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 15
  h = Math.imul(h, 2246822507)
  h ^= h >>> 13
  h = Math.imul(h, 3266489909)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const campana = (x: number, centro: number, ancho: number) => Math.exp(-((x - centro) ** 2) / (2 * ancho ** 2))

/** Pedidos por minuto a esa hora: poco de madrugada, picos al mediodía y a la noche (hora de Argentina). */
function trafico(t: number): number {
  const hora = (((t / 3600 - 3) % 24) + 24) % 24
  const dia = Math.floor((t / 86400 + 4 - 3 / 24) % 7) // 0 = domingo
  const finde = dia === 0 || dia === 6 ? 1.25 : 1
  return (5 + 34 * campana(hora, 12.5, 2.2) + 52 * campana(hora, 20, 2.6) + 8 * campana(hora, 16, 3)) * finde
}

/** Algunas horas tienen un rato en que el servicio de OCR falla. */
function incidente(t: number): boolean {
  const hora = Math.floor(t / 3600)
  const minuto = Math.floor((t % 3600) / 60)
  return ruido('incidente', hora) < 0.45 && minuto >= 22 && minuto < 31
}

const ENDPOINTS: [metodo: string, uri: string, parte: number, ms: number, ok: string][] = [
  ['GET', '/offers', 0.22, 90, '200'],
  ['GET', '/sepa/productos', 0.14, 140, '200'],
  ['GET', '/sepa/productos/{ean}', 0.1, 60, '200'],
  ['GET', '/sepa/productos/{ean}/sucursales', 0.05, 180, '200'],
  ['GET', '/tickets', 0.09, 70, '200'],
  ['GET', '/tickets/{id}', 0.06, 55, '200'],
  ['POST', '/tickets/scan', 0.03, 620, '200'],
  ['GET', '/points/me', 0.07, 35, '200'],
  ['GET', '/users/me', 0.07, 30, '200'],
  ['GET', '/products/followed/eans', 0.05, 28, '200'],
  ['POST', '/auth/login', 0.04, 240, '200'],
  ['POST', '/auth/register', 0.008, 310, '201'],
  ['GET', '/stores/nearby', 0.04, 210, '200'],
  ['GET', '/savings/report', 0.03, 160, '200'],
  ['POST', '/products/followed', 0.012, 65, '201'],
  ['POST', '/push/register', 0.02, 45, '204'],
]

const PANTALLAS: [nombre: string, parte: number, segundos: number][] = [
  ['Main.home', 0.26, 38],
  ['Main.offers', 0.19, 52],
  ['OfferDetail', 0.12, 24],
  ['ScanBarcode', 0.08, 31],
  ['TicketHistory', 0.07, 18],
  ['CaptureTicket', 0.06, 44],
  ['Compare', 0.06, 47],
  ['TicketDetail', 0.05, 35],
  ['Main.profile', 0.04, 15],
  ['FollowedProducts', 0.03, 22],
  ['Points', 0.02, 19],
  ['MonthlyAnalysis', 0.02, 41],
]

const HOSTS: [host: string, parte: number, ms: number][] = [
  ['offer-scraper-ofertar.qr2vg3.easypanel.host', 0.16, 130],
  ['ocr-api-ofertar-ocr-ofertar.qr2vg3.easypanel.host', 0.03, 4200],
  ['exp.host', 0.02, 260],
  ['world.openfoodfacts.org', 0.012, 480],
  ['www.cotodigital3.com.ar', 0.012, 610],
]

const REPOSITORIOS: [repo: string, metodo: string, parte: number, ms: number][] = [
  ['UserRepository', 'findByEmail', 0.9, 2.1],
  ['TicketRepository', 'findByUserIdOrderByCreatedAtDesc', 0.1, 6.4],
  ['SepaProductoRepository', 'buscar', 0.14, 38],
  ['SepaPrecioComercioRepository', 'findByEan', 0.1, 12],
  ['FollowedProductRepository', 'findEansByUserId', 0.05, 1.8],
  ['PointsTransactionRepository', 'sumByUserId', 0.07, 3.2],
  ['FavoriteStoreChainRepository', 'findByUserId', 0.22, 1.6],
  ['PushTokenRepository', 'findByToken', 0.02, 1.4],
  ['TicketRepository', 'save', 0.03, 9.5],
]

class Constructor {
  readonly series: Series[] = []
  private readonly intervalos: Intervalo[]

  constructor(intervalos: Intervalo[]) {
    this.intervalos = intervalos
  }

  private agregar(name: string, kind: Kind, tags: Record<string, string>, punto: (i: Intervalo) => Point | null) {
    const points: Point[] = []
    for (const i of this.intervalos) {
      const p = punto(i)
      if (p && p.count > 0) points.push(p)
    }
    if (points.length) this.series.push({ name, kind, tags, points })
  }

  /** `porMinuto(t)` eventos por minuto y `ms(t)` su duración típica. */
  timer(name: string, tags: Record<string, string>, porMinuto: (t: number) => number, ms: (t: number) => number) {
    const clave = name + JSON.stringify(tags)
    this.agregar(name, 'timer', tags, ({ t, minutos }) => {
      const n = entero(porMinuto(t) * minutos * (0.75 + 0.5 * ruido(clave, t)), ruido(clave + 'n', t))
      if (n <= 0) return null
      const base = ms(t) * (0.85 + 0.3 * ruido(clave + 'ms', t))
      const p95 = base * (1.9 + 0.8 * ruido(clave + 'p95', t))
      return { t, count: n, sum: n * base, max: p95 * (1.2 + 1.5 * ruido(clave + 'max', t)), p50: base * 0.82, p95, p99: p95 * 1.45 }
    })
  }

  counter(name: string, tags: Record<string, string>, porMinuto: (t: number) => number) {
    const clave = name + JSON.stringify(tags)
    this.agregar(name, 'counter', tags, ({ t, minutos }) => {
      const n = entero(porMinuto(t) * minutos * (0.7 + 0.6 * ruido(clave, t)), ruido(clave + 'n', t))
      return n > 0 ? { t, count: n, sum: n, max: n } : null
    })
  }

  /** Un gauge se muestrea una vez por minuto: el intervalo guarda el promedio y el pico. */
  gauge(name: string, tags: Record<string, string>, valor: (t: number) => number) {
    this.agregar(name, 'gauge', tags, ({ t, minutos }) => {
      const muestras = Math.max(1, Math.round(minutos))
      let suma = 0
      let max = 0
      for (let k = 0; k < muestras; k++) {
        // En pasos largos alcanza con muestrear algunos minutos del intervalo.
        const v = Math.max(0, valor(t + Math.floor((k * minutos * 60) / muestras)))
        suma += v
        max = Math.max(max, v)
      }
      return { t, count: muestras, sum: suma, max }
    })
  }
}

/** Redondea sin perder los eventos raros: 0,3 es "1 de cada 3 veces", no "nunca". */
function entero(v: number, azar: number): number {
  const piso = Math.floor(v)
  return piso + (azar < v - piso ? 1 : 0)
}

export function demoSnapshot(rango: Range, ahora: number): Snapshot {
  const from = Math.floor((ahora - rango.seconds) / rango.step) * rango.step
  const fin = Math.floor((ahora - 5) / 60) * 60
  const intervalos: Intervalo[] = []
  for (let t = from; t < fin; t += rango.step) {
    intervalos.push({ t, minutos: (Math.min(t + rango.step, fin) - t) / 60 })
  }
  const c = new Constructor(intervalos)

  // ── API ──
  for (const [method, uri, parte, ms, ok] of ENDPOINTS) {
    const escaneo = uri === '/tickets/scan'
    const lento = (t: number) => ms * (incidente(t) && escaneo ? 3.2 : 1)
    c.timer('http.server.requests', { method, uri, status: ok }, (t) => trafico(t) * parte * (incidente(t) && escaneo ? 0.25 : 1), lento)
    if (uri === '/auth/login') {
      c.timer('http.server.requests', { method, uri, status: '401' }, (t) => trafico(t) * parte * 0.14, () => 190)
    }
    if (escaneo) {
      c.timer('http.server.requests', { method, uri, status: '502' }, (t) => (incidente(t) ? trafico(t) * parte * 0.75 : 0), () => 5200)
      c.timer('http.server.requests', { method, uri, status: '413' }, (t) => trafico(t) * parte * 0.02, () => 40)
    }
    if (uri === '/sepa/productos') {
      c.timer('http.server.requests', { method, uri, status: '500', exception: 'QueryTimeoutException' }, (t) => trafico(t) * parte * 0.004, () => 4800)
    }
  }
  c.timer('http.server.requests', { method: 'GET', uri: 'UNKNOWN', status: '401' }, (t) => trafico(t) * 0.015, () => 3)

  // ── Infraestructura ──
  const MB = 1024 * 1024
  c.gauge('jvm.memory.used', { area: 'heap' }, (t) => (210 + 190 * ((Math.floor(t / 60) % 23) / 23) + 30 * ruido('heap', t)) * MB)
  c.gauge('jvm.memory.max', { area: 'heap' }, () => 1024 * MB)
  c.gauge('jvm.threads.live', {}, (t) => 38 + trafico(t) / 5 + 3 * ruido('hilos', t))
  c.gauge('process.cpu.usage', {}, (t) => 0.02 + trafico(t) * 0.0032 + 0.02 * ruido('cpu', t))
  c.gauge('system.cpu.usage', {}, (t) => 0.07 + trafico(t) * 0.004 + 0.04 * ruido('cpus', t))
  c.gauge('hikaricp.connections.active', {}, (t) => Math.round(trafico(t) / 14 + (incidente(t) ? 3 : 0) + ruido('pool', t)))
  c.gauge('hikaricp.connections.idle', {}, (t) => Math.max(0, 10 - Math.round(trafico(t) / 14)))
  c.gauge('hikaricp.connections.pending', {}, (t) => (incidente(t) && ruido('pend', t) > 0.6 ? 1 : 0))
  c.gauge('hikaricp.connections.max', {}, () => 20)
  c.counter('logback.events', { level: 'warn' }, (t) => trafico(t) * 0.02 + (incidente(t) ? 0.4 : 0))
  c.counter('logback.events', { level: 'error' }, (t) => (incidente(t) ? trafico(t) * 0.022 : trafico(t) * 0.0006))
  for (const [host, parte, ms] of HOSTS) {
    const ocr = host.startsWith('ocr-')
    c.timer('demo.outbound.requests', { host, outcome: 'ok' }, (t) => trafico(t) * parte * (incidente(t) && ocr ? 0.2 : 1), () => ms)
    c.timer('demo.outbound.requests', { host, outcome: ocr ? 'http_5xx' : 'error' }, (t) => trafico(t) * parte * (incidente(t) && ocr ? 0.8 : 0.008), () => ms * 1.4)
  }
  for (const [repository, method, parte, ms] of REPOSITORIOS) {
    c.timer('spring.data.repository.invocations', { repository, method, state: 'SUCCESS' }, (t) => trafico(t) * parte, () => ms)
  }
  c.counter('demo.ratelimit.rejected', { regla: 'auth' }, (t) => (ruido('rl', Math.floor(t / 1800)) > 0.82 ? 2.5 : 0))

  // ── Negocio ──
  c.counter('demo.tickets.processed', { status: 'processed' }, (t) => (incidente(t) ? 0.1 : 1) * trafico(t) * 0.026)
  c.counter('demo.tickets.processed', { status: 'failed' }, (t) => trafico(t) * (incidente(t) ? 0.02 : 0.0016))
  c.counter('demo.tickets.processed', { status: 'duplicate' }, (t) => trafico(t) * 0.0012)
  c.gauge('demo.users.total', {}, (t) => 1184 + Math.floor((t - 1_780_000_000) / 5400))
  c.gauge('demo.tickets.total', {}, (t) => 5320 + Math.floor((t - 1_780_000_000) / 1300))

  // ── App ──
  const dispositivos = (t: number) => trafico(t) / 2.6
  c.gauge('app.devices.active', { platform: 'android' }, (t) => Math.round(dispositivos(t) * 0.68 + ruido('and', t)))
  c.gauge('app.devices.active', { platform: 'ios' }, (t) => Math.round(dispositivos(t) * 0.27 + ruido('ios', t)))
  c.gauge('app.devices.active', { platform: 'web' }, (t) => Math.round(dispositivos(t) * 0.05 + 0.4 * ruido('web', t)))
  c.counter('app.sessions', { platform: 'android', version: '1.0.0' }, (t) => trafico(t) * 0.05)
  c.counter('app.sessions', { platform: 'ios', version: '1.0.0' }, (t) => trafico(t) * 0.02)
  c.timer('app.start', { platform: 'android' }, (t) => trafico(t) * 0.05, () => 1450)
  c.timer('app.start', { platform: 'ios' }, (t) => trafico(t) * 0.02, () => 880)
  for (const [screen, parte, segundos] of PANTALLAS) {
    c.counter('app.screen.views', { screen }, (t) => trafico(t) * 0.55 * parte)
    c.timer('app.screen.time', { screen }, (t) => trafico(t) * 0.5 * parte, () => segundos * 1000)
  }
  for (const [method, uri, parte, ms] of ENDPOINTS) {
    const endpoint = `${method} ${uri.replace('{ean}', '{id}')}`
    const escaneo = uri === '/tickets/scan'
    c.timer('app.api.requests', { endpoint, outcome: 'ok' }, (t) => trafico(t) * parte * 0.92 * (incidente(t) && escaneo ? 0.25 : 1), () => ms + 140)
    c.timer('app.api.requests', { endpoint, outcome: 'network' }, (t) => trafico(t) * parte * 0.012, () => 2600)
    if (uri === '/auth/login') c.timer('app.api.requests', { endpoint, outcome: 'http_4xx' }, (t) => trafico(t) * parte * 0.14, () => 330)
    if (escaneo) {
      c.timer('app.api.requests', { endpoint, outcome: 'http_5xx' }, (t) => (incidente(t) ? trafico(t) * parte * 0.75 : 0), () => 5400)
      c.timer('app.api.requests', { endpoint, outcome: 'timeout' }, (t) => trafico(t) * parte * 0.03, () => 12000)
    }
  }
  c.counter('app.errors', { kind: 'js', platform: 'android' }, (t) => trafico(t) * 0.0035)
  c.counter('app.errors', { kind: 'contract', platform: 'android' }, (t) => trafico(t) * 0.002)
  c.counter('app.errors', { kind: 'js', platform: 'ios' }, (t) => trafico(t) * 0.001)
  c.counter('app.events', { name: 'ticket_upload_photo_ok' }, (t) => (incidente(t) ? 0.2 : 1) * trafico(t) * 0.022)
  c.counter('app.events', { name: 'ticket_upload_photo_error' }, (t) => trafico(t) * (incidente(t) ? 0.02 : 0.001))
  c.counter('app.events', { name: 'ticket_upload_pdf_ok' }, (t) => trafico(t) * 0.004)
  c.counter('app.events', { name: 'product_followed' }, (t) => trafico(t) * 0.011)
  c.counter('app.events', { name: 'logout' }, (t) => trafico(t) * 0.003)

  return {
    series: { from, to: ahora, step: rango.step, series: c.series },
    catalog: [...new Map(c.series.map((s) => [s.name, { name: s.name, kind: s.kind, lastTs: fin - 60 }])).values()],
    status: {
      serverTime: ahora,
      uptimeSeconds: 3 * 86400 + 4 * 3600 + (ahora % 3600),
      lastSampleTs: fin - 60,
      retentionDays: 14,
      enabled: true,
    },
    errors: erroresDeEjemplo(from, fin),
    fetchedAt: ahora,
  }
}

const ERRORES: Omit<AppError, 'id' | 'ts'>[] = [
  {
    kind: 'js',
    message: "TypeError: Cannot read property 'retailerName' of undefined",
    stack: "TypeError: Cannot read property 'retailerName' of undefined\n    at OfferDetailScreen (src/screens/OfferDetailScreen.tsx:84:31)\n    at renderWithHooks (react-native-renderer.js:7363:18)",
    screen: 'OfferDetail',
    platform: 'android',
    appVersion: '1.0.0',
    osVersion: '34',
    fatal: false,
  },
  {
    kind: 'contract',
    message: 'GET /sepa/productos/{id}: comercios.0.precioPromedio: Invalid input: expected number, received null',
    stack: null,
    screen: 'ScanBarcode',
    platform: 'android',
    appVersion: '1.0.0',
    osVersion: '33',
    fatal: false,
  },
  {
    kind: 'js',
    message: 'Error: Camera is not ready yet. Wait for onCameraReady before taking a picture',
    stack: 'Error: Camera is not ready yet\n    at takePictureAsync (expo-camera/build/CameraView.js:212:15)\n    at CaptureTicketScreen (src/screens/CaptureTicketScreen.tsx:141:22)',
    screen: 'CaptureTicket',
    platform: 'ios',
    appVersion: '1.0.0',
    osVersion: '18.5',
    fatal: true,
  },
]

function erroresDeEjemplo(desde: number, hasta: number): AppError[] {
  const out: AppError[] = []
  const paso = Math.max(240, Math.floor((hasta - desde) / 40))
  for (let t = Math.floor(desde / paso) * paso; t < hasta; t += paso) {
    const azar = ruido('error', t)
    if (t < desde || azar > trafico(t) / 130) continue
    const modelo = ERRORES[Math.floor(ruido('cual', t) * ERRORES.length)]
    out.push({ ...modelo, id: t, ts: t + Math.floor(azar * paso) })
  }
  return out.sort((a, b) => b.ts - a.ts).slice(0, 50)
}
