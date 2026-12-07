# OfertAR: tablero de métricas

Tablero web (Vite + React + TypeScript) que muestra en un solo lugar cómo anda OfertAR: la API,
la app en los teléfonos, la infraestructura del backend y el uso del producto.

No tiene base ni servidor propio. Lee todo del backend ([PP-ofertar](../PP-ofertar)), que guarda
una muestra de sus métricas por minuto y recibe la telemetría anónima de la app
([PP-ofertar-fe](../PP-ofertar-fe)).

```
app (PP-ofertar-fe) ──POST /telemetry/events──▶ backend (PP-ofertar) ──▶ MySQL (metric_samples, app_error_events)
                                                        ▲
tablero (este repo) ──GET /telemetry/status|series|errors┘
```

## Cómo correrlo

Hace falta Node 20.19 o más nuevo.

```bash
npm install
npm run dev        # http://localhost:5173
```

En desarrollo el tablero consulta `/api` y Vite lo reenvía al backend, por defecto
`http://localhost:8080`. Para apuntar a otro, copiá `.env.example` a `.env.local` y definí
`VITE_PROXY_TARGET`.

Sin backend a mano: abrí `http://localhost:5173/?demo` o tildá «Datos de ejemplo». Son datos
generados en el navegador y el tablero lo avisa con una franja.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga |
| `npm run build` | Chequea tipos y genera `dist/` |
| `npm run preview` | Sirve `dist/` para probar el build |
| `npm test` | Tests de los cálculos (`src/lib/derive.test.ts`) |
| `npm run typecheck` | Solo tipos |

## Publicarlo

`npm run build` deja un sitio estático en `dist/`; se sirve desde cualquier hosting de archivos.

- `VITE_API_URL` (al momento del build): URL del backend. Sin definir, usa el de producción.
- En el backend, `METRICAS_CORS_ALLOWED_ORIGINS` tiene que permitir el dominio del tablero
  (por defecto permite cualquiera).

## Qué muestra

| Sección | Contenido | De dónde sale |
| --- | --- | --- |
| API | Pedidos por minuto, errores 4xx/5xx, p50/p95/p99, tabla por endpoint | `http.server.requests` |
| App | Dispositivos activos, pantallas más vistas, espera vista desde el teléfono, arranque, errores | `app.*` (telemetría de la app) |
| Infraestructura | Memoria, CPU, pool de MySQL, servicios externos, logs, consultas por repositorio | `jvm.*`, `process.*`, `hikaricp.*`, `ofertar.outbound.requests`, `logback.events`, `spring.data.repository.invocations` |
| Negocio | Usuarios, tickets, ingresos, cuentas nuevas, acciones en la app | `ofertar.*`, `app.events`, `/auth/**` |

Se ve un sector a la vez, en pestañas (cada una tiene su URL: `#api`, `#negocio`…). Arranca en
**Resumen**: el ticket resume el rango elegido y marca lo que conviene revisar, con un gráfico
clave por sector. Cada sector abre con la pregunta que responde y para quién es; muestra primero
los gráficos principales y deja el resto plegado en «Ver…». Cada gráfico explica qué busca
mostrar, tiene «Cómo leerlo» y su tabla equivalente en «Ver tabla». El selector va de 15 minutos
a 7 días y los datos se refrescan solos cada 30 segundos.

## Dónde está cada cosa

```
src/
  lib/config.ts      URL del backend, rangos, lista de métricas que se piden
  lib/api.ts         Pedidos a /telemetry/** y mensajes de error
  lib/derive.ts      Cálculos sobre las series (tasas, percentiles, rankings); con tests
  lib/demo.ts        Datos de ejemplo
  lib/types.ts       Forma de las respuestas del backend
  sections/          Una sección del tablero por archivo
  components/        Gráfico de tiempo, barras, paneles, ticket
```

## Sumar una métrica

1. Backend: `Metricas.contar("ofertar.algo", "tag", "valor")` o `Metricas.tiempo(...)`. Todo lo que
   empieza con `ofertar.` se guarda solo. Desde la app: `trackEvent("algo")`.
2. Tablero: agregá el nombre a `METRICAS` en `src/lib/config.ts` y dibujala en la sección que
   corresponda con los componentes de `src/components/`.

## A tener en cuenta

Los endpoints `/telemetry/**` del backend son públicos: devuelven datos agregados y anónimos, pero
cualquiera que conozca la URL puede leerlos. Si eso no alcanza, hay que restringir los `GET` a rol
ADMIN en `SecurityConfig` y sumar login al tablero.
"# metrics-dashboard" 
