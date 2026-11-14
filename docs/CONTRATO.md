# Contrato para vincular un proyecto

Un proyecto se puede vincular al monitor si su backend expone estos endpoints. El monitor
los consulta desde su servidor (no desde el navegador), así que el backend **no necesita
CORS** para esto.

| Endpoint | Obligatorio | Para qué |
| --- | --- | --- |
| `GET /telemetry/status` | Sí | Reloj del servidor y estado de las métricas |
| `GET /telemetry/metrics` | Sí | Qué métricas tienen datos recientes |
| `GET /telemetry/series` | Sí | Las series de tiempo |
| `GET /telemetry/errors` | No | Últimos errores reportados por la app |

La URL que se carga en el monitor es la raíz: si los endpoints están en
`https://api.ejemplo.com/v1/telemetry/...`, se vincula `https://api.ejemplo.com/v1`.

Todos los tiempos son **epoch en segundos (UTC)** y las duraciones, **milisegundos**.

## Autenticación

Si el proyecto tiene clave de lectura cargada, el monitor manda en cada pedido:

```
X-Monitor-Key: <clave>
```

El backend debería rechazar con `401` los `GET /telemetry/**` que no la traigan. Sin eso sus
métricas quedan públicas para cualquiera que conozca la URL, tenga o no cuenta en el monitor.
La clave es un secreto compartido: generala larga y al azar, y cargala en el backend por
variable de entorno.

## `GET /telemetry/status`

```json
{ "serverTime": 1794694810, "uptimeSeconds": 274810, "lastSampleTs": 1794694740, "retentionDays": 14, "enabled": true }
```

- `serverTime`: la hora del backend. El monitor arma los rangos con este reloj, no con el del navegador.
- `lastSampleTs`: inicio del último minuto guardado, o `null` si todavía no hay ninguno.
- `enabled`: si el backend está guardando muestras.

## `GET /telemetry/metrics`

Las métricas con al menos una muestra en las últimas 24 horas.

```json
[{ "name": "http.server.requests", "kind": "timer", "lastTs": 1794694740 }]
```

`kind` es `timer`, `counter` o `gauge`.

## `GET /telemetry/series`

Parámetros:

| Parámetro | | |
| --- | --- | --- |
| `name` | repetible, de 1 a 40 | Métricas a traer. El monitor pide también las que el proyecto no tiene: se ignoran. |
| `from`, `to` | epoch en segundos | Rango; `from` incluido, `to` excluido. |
| `step` | segundos, múltiplo de 60 | Tamaño de cada intervalo. El backend puede agrandarlo y devuelve el que usó. |

```json
{
  "from": 1794691200,
  "to": 1794694800,
  "step": 60,
  "series": [
    {
      "name": "http.server.requests",
      "kind": "timer",
      "tags": { "method": "GET", "uri": "/offers", "status": "200" },
      "points": [{ "t": 1794691200, "count": 42, "sum": 3864, "max": 310, "p50": 80, "p95": 240, "p99": 300 }]
    }
  ]
}
```

Una serie es una combinación de nombre y tags. Cada punto es un intervalo de `step` segundos
que empieza en `t`; los intervalos sin actividad no se mandan.

| `kind` | `count` | `sum` | `max` | `p50`, `p95`, `p99` |
| --- | --- | --- | --- | --- |
| `timer` | eventos | milisegundos acumulados | el más lento | opcionales |
| `counter` | eventos | igual a `count` | el mayor por minuto | no van |
| `gauge` | muestras promediadas | suma de los valores (`sum / count` = promedio) | el pico | no van |

Los tags tienen que ser de pocos valores posibles (un estado, un host), nunca un id.

## `GET /telemetry/errors` (opcional)

Solo se pide si el proyecto tiene métricas `app.*`. Parámetros: `from` (epoch) y `limit`.
Del más nuevo al más viejo:

```json
[{ "id": 1, "ts": 1794694000, "kind": "js", "message": "TypeError: ...", "stack": "...", "screen": "Home",
   "platform": "android", "appVersion": "1.0.0", "osVersion": "34", "fatal": false }]
```

## Nombres de métricas

El monitor decide qué dibujar por el nombre. Ninguno es obligatorio: lo que falta no se muestra.

### Con lugar fijo

| Métrica | Tipo | Tags que se usan | Dónde se ve |
| --- | --- | --- | --- |
| `http.server.requests` | timer | `method`, `uri`, `status` | Sección API |
| `app.devices.active` | gauge | `platform` | App |
| `app.sessions` | counter | `platform`, `version` | App |
| `app.start` | timer | `platform` | App |
| `app.screen.views` | counter | `screen` | App |
| `app.screen.time` | timer | `screen` | App |
| `app.api.requests` | timer | `endpoint`, `outcome` | App |
| `app.errors` | counter | `kind`, `platform` | App |
| `app.events` | counter | `name` | Proyecto: «Acciones en la app» |
| `jvm.memory.used`, `jvm.memory.max` | gauge | `area` | Infraestructura: Memoria |
| `jvm.threads.live` | gauge | | Infraestructura: Hilos |
| `process.cpu.usage`, `system.cpu.usage` | gauge (0 a 1) | | Infraestructura: Procesador |
| `hikaricp.connections.active`, `.idle`, `.pending`, `.max` | gauge | | Infraestructura: Conexiones |
| `spring.data.repository.invocations` | timer | `repository`, `method`, `state` | Infraestructura: Consultas |
| `logback.events` | counter | `level` (`warn`, `error`) | Infraestructura: Logs |
| `<prefijo>.outbound.requests` | timer | `host`, `outcome` (`ok` u otro) | Infraestructura: Servicios externos |
| `<prefijo>.ratelimit.rejected` | counter | `regla` o `rule` | Infraestructura: Rate limiting |

Son los nombres que usa Micrometer en un backend Spring Boot. Un backend en otro stack puede
mandar los mismos nombres para aprovechar esos paneles.

Además, si `http.server.requests` trae `POST /auth/login` o `POST /auth/register`, la sección
Proyecto muestra inicios de sesión y cuentas nuevas.

### Métricas propias

Cualquier otro nombre es una métrica propia del proyecto y se grafica sola en la sección
Proyecto, según su tipo:

| Tipo | Cómo se ve |
| --- | --- |
| `gauge` sin tags | Un número con su tendencia (por ejemplo, usuarios en total) |
| `gauge` con tags | Una línea por serie |
| `counter` | Barras apiladas por intervalo, una serie por combinación de tags |
| `timer` | Línea de duración promedio, una por combinación de tags |

El título sale del nombre: `tienda.pedidos_creados` se muestra como «Pedidos creados» (el
prefijo se quita si todas las métricas propias lo comparten). Conviene nombrarlas pensando en
cómo se van a leer. Se piden hasta 40 métricas por proyecto, contando las de lugar fijo.

## Implementación de referencia

`PP-ofertar` (Spring Boot): `TelemetryController`, `MetricasSnapshotService` y la migración
`V9__metricas.sql`. Guarda una fila por serie y por minuto, y agrega al consultar.
