# metrics-dashboard

Monitor de métricas para varios proyectos: un tablero web con login que muestra, de cada
proyecto vinculado, cómo anda su API, su app, su infraestructura y sus métricas propias.

No guarda métricas. Cada proyecto las guarda en su propio backend y las expone en
`/telemetry/**`; el monitor se las pide en el momento. Lo único que el monitor guarda son sus
cuentas y la lista de proyectos vinculados.

```
navegador ──sesión──▶ monitor (este repo) ──X-Monitor-Key──▶ backend del proyecto A  /telemetry/**
                      cuentas + proyectos  └────────────────▶ backend del proyecto B  /telemetry/**
```

Para vincular un proyecto no hay que tocar este repo: alcanza con que su backend cumpla el
[contrato](docs/CONTRATO.md) y que una cuenta admin cargue su URL en Ajustes.

## Cómo correrlo

Hace falta Node 20.19 o más nuevo.

```bash
npm install
npm run dev        # http://localhost:5173
```

La primera vez se crea la cuenta `admin` y su contraseña aparece **una sola vez** en la consola.
Para elegirla, copiá `.env.example` a `.env.local` y definí `MONITOR_ADMIN_PASSWORD` antes de
arrancar.

Después:

1. Entrá con esa cuenta.
2. En **Ajustes → Proyectos**, vinculá un proyecto con la URL de su backend (por ejemplo
   `http://localhost:8080`) y, si las protege, su clave de lectura. «Probar conexión» avisa si
   la URL o la clave están mal.
3. En **Ajustes → Cuentas**, creá las cuentas del equipo.

Sin ningún backend a mano: `http://localhost:5173/?demo`, o «Ver una demo con datos de ejemplo»
en la pantalla de login. Son datos generados en el navegador y el tablero lo avisa.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Sitio y API en un solo proceso, con recarga |
| `npm run build` | Chequea tipos y compila el sitio (`dist/`) y el servidor (`dist-server/`) |
| `npm start` | Corre lo compilado: un proceso sirve el sitio y la API (puerto 8787) |
| `npm test` | Tests de la API, de los cálculos y de las métricas propias |
| `npm run typecheck` | Solo tipos |

## Cuentas y permisos

| | Equipo | Admin |
| --- | --- | --- |
| Ver el tablero de todos los proyectos | Sí | Sí |
| Cambiar su propia contraseña | Sí | Sí |
| Vincular, editar y quitar proyectos | No | Sí |
| Crear y quitar cuentas, cambiar roles y contraseñas | No | Sí |

No hay registro abierto: las cuentas las crea un admin. Siempre queda al menos una cuenta admin.

## Publicarlo

Es un servidor de Node, no un sitio estático: necesita un hosting que corra un proceso y le dé
un disco persistente (Easypanel, Railway, Render, un VPS). El `Dockerfile` arma una imagen lista.

- **Volumen:** montá uno en `/data`. Ahí queda `monitor.json` (cuentas, proyectos y sus claves);
  sin volumen se pierde en cada deploy.
- **Variables:** `MONITOR_ADMIN_PASSWORD` para la primera cuenta admin. El resto es opcional y
  está explicado en `.env.example`.
- **HTTPS:** publicalo solo detrás de HTTPS. La imagen ya trae `MONITOR_TRUST_PROXY=1`, que hace
  que la cookie de sesión salga con `Secure` cuando el proxy del hosting termina el TLS.
- **Puerto:** 8787 (`PORT` para cambiarlo).

Sin Docker: `npm ci && npm run build && npm start`, con las mismas variables.

## Seguridad: qué protege el login y qué no

- El navegador solo habla con el monitor. Las URL internas y las claves de lectura de los
  proyectos quedan en el servidor y nunca llegan al navegador.
- Las contraseñas se guardan con scrypt. La sesión es una cookie `HttpOnly`, `SameSite=Lax`,
  que vence a los 7 días; cambiar una contraseña cierra las demás sesiones de esa cuenta.
- Ocho intentos fallidos de login por cuenta e IP en 15 minutos bloquean nuevos intentos.
- **El login protege al monitor, no a los backends.** Si un proyecto deja `/telemetry/**`
  abierto, sus métricas se pueden leer pegándole directo a su backend, sin pasar por acá. Para
  cerrarlo, el backend tiene que exigir la clave de lectura (ver el contrato).
- `monitor.json` guarda las claves de lectura en texto plano: cuidá ese archivo como a un `.env`.

## Qué muestra

| Sección | Contenido | Aparece si el proyecto expone |
| --- | --- | --- |
| API | Pedidos por minuto, errores 4xx/5xx, p50/p95/p99, tabla por endpoint | `http.server.requests` |
| App | Dispositivos activos, pantallas, espera vista desde el dispositivo, arranque, errores | alguna métrica `app.*` |
| Infraestructura | Memoria, CPU, pool de conexiones, servicios externos, logs, consultas, rate limiting | la métrica de cada panel |
| Proyecto | Un panel por cada métrica propia, más logins, registros y eventos de la app | cualquier otra métrica |

Una sección o un panel sin su métrica directamente no se dibuja, así que un servicio chico sin
app ni JVM muestra solo lo que tiene. El detalle de nombres y formatos está en el
[contrato](docs/CONTRATO.md).

## Dónde está cada cosa

```
server/
  app.ts             La API: sesión, cuentas, proyectos y el reenvío a /telemetry/** de cada uno
  auth.ts            Contraseñas (scrypt) y sesiones firmadas
  store.ts           monitor.json
  index.ts           Entrada de producción: API + sitio compilado
src/
  App.tsx            Qué pantalla va: demo, login, ajustes o tablero
  Monitor.tsx        El tablero de un proyecto
  Login.tsx, Ajustes.tsx
  lib/custom.ts      Qué métricas son conocidas y cómo se grafican las propias; con tests
  lib/derive.ts      Cálculos sobre las series (tasas, percentiles, rankings); con tests
  lib/api.ts         Carga de un proyecto y mensajes de error
  lib/demo.ts        Datos de ejemplo
  sections/          Una sección del tablero por archivo
  components/        Gráfico de tiempo, barras, paneles, ticket
docs/CONTRATO.md     Lo que tiene que exponer un proyecto para vincularse
```
