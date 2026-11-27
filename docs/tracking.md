# Seguimiento y notificaciones

El BFF expone cinco operaciones GraphQL de seguimiento y traduce sus llamadas a Tracking mediante RabbitMQ. La integración es opcional por configuración; sin destino AMQP, las operaciones fallan con `SERVICE_UNAVAILABLE`. El adaptador no accede a tablas de Tracking.

## Operaciones GraphQL

| Operación | Acceso | Solicitud a Tracking | Resultado GraphQL |
| --- | --- | --- | --- |
| `followDomain(input)` | Autenticado | `FollowDomain` con dominio validado | `FollowedDomain` |
| `unfollowDomain(input)` | Autenticado | `UnfollowDomain` | Dominio y si existía seguimiento |
| `followedDomains(page)` | Autenticado | `ListFollowedDomains` | Conexión paginada propia |
| `notifications(page)` | Autenticado | `ListNotifications` | Conexión paginada propia |
| `markNotificationRead(id)` | Autenticado | Primero lectura privada `GetNotification`, luego `MarkNotificationRead` | El tipo GraphQL `Notification` completo, con el `readAt` actualizado |

`GetNotification` solo existe en el protocolo AMQP interno y no se expone como campo GraphQL. Permite obtener por ID la notificación del sujeto sin recorrer todas las páginas (`O(N)`); si no existe o pertenece a otra persona, devuelve `NOT_FOUND`. La operación de marcado conserva la respuesta AMQP existente `{ id, readAt }`; el BFF usa la lectura previa para devolver el objeto `Notification` ya definido en SDL.

La identidad se deriva de la sesión JWT verificada por el BFF y se envía en `IdentityContextV1` (`subjectId`, `role`, `correlationId`, `authVersion`). Ninguna mutación acepta propietario desde los argumentos del cliente. Cada campo privado se somete al límite general de 120 solicitudes por minuto por sujeto; los alias GraphQL también se contabilizan.

## Tipo GraphQL y ejemplo ficticio

El SDL actual declara `Notification` con `id`, `domain`, `message`, `createdAt` y `readAt`. `domain` es nullable: los eventos `AnalysisCompleted` pueden originarse sin un dominio asociado. `type` y `caseId` están en el modelo interno de Tracking, pero no son campos del tipo GraphQL actual. El esquema permite seleccionar solo campos requeridos por la interfaz.

Consulta y variables ficticias:

```graphql
query Notificaciones($page: PageInput) {
  notifications(page: $page) {
    nodes { id domain message createdAt readAt }
    pageInfo { endCursor hasNextPage }
  }
}
```

```json
{"page":{"first":20}}
```

Respuesta ficticia válida con `domain: null`:

```json
{
  "data": {
    "notifications": {
      "nodes": [{
        "id": "notification-demo-01",
        "domain": null,
        "message": "El análisis del caso terminó.",
        "createdAt": "2026-11-27T12:00:00Z",
        "readAt": null
      }],
      "pageInfo": {"endCursor": null, "hasNextPage": false}
    }
  }
}
```

`markNotificationRead(id: "notification-demo-01")` devuelve la misma selección de `Notification`; el ejemplo ilustra el resultado, no una notificación real ni una llamada ejecutada. La interfaz web todavía no consume este objeto.

## Transporte AMQP

El cliente usa directamente `amqplib` y el contrato v1. Publica en el exchange directo `scamradar.rpc` con routing key `tracking.request.v1`, JSON UTF-8 y confirmación de publicación. Cada conexión crea una cola de respuesta exclusiva, no durable y autoeliminable. El mensaje usa `message_id = correlation_id = requestId` (UUID generado por el BFF); el cuerpo también lleva el `correlationId` de la solicitud autenticada y `deadlineAt`.

La respuesta solo completa una llamada si el encabezado AMQP coincide con `requestId` y el cuerpo coincide en `requestId`, `correlationId` y versión. Una respuesta mal formada o un mensaje devuelto genera `SERVICE_UNAVAILABLE`; respuestas desconocidas o tardías se ignoran. Se permiten hasta 100 llamadas pendientes por cliente.

El plazo efectivo es el menor entre el deadline HTTP/GraphQL restante y `TRACKING_RPC_TIMEOUT_MS`; si expira, se devuelve `TIMEOUT`. No se reintentan automáticamente las mutaciones. Una caída del canal rechaza las llamadas pendientes con `SERVICE_UNAVAILABLE`; una solicitud posterior puede iniciar una conexión nueva. El cierre de la aplicación rechaza pendientes, elimina la cola temporal y espera el cierre del canal y la conexión.

Errores remotos reconocidos conservan códigos públicos como `BAD_USER_INPUT`, `NOT_FOUND`, `FORBIDDEN` y `CONFLICT`. Los códigos de versión u operación incompatibles, respuestas inesperadas y fallos de transporte se convierten en `SERVICE_UNAVAILABLE`. No se exponen texto interno ni trazas.

## Configuración

| Variable | Uso |
| --- | --- |
| `TRACKING_AMQP_URL` | URL privada AMQP con usuario, contraseña y host. Omitirla o dejarla vacía instala el gateway indisponible sin abrir conexión. Una URL presente debe ser válida y contener credenciales. |
| `TRACKING_RPC_TIMEOUT_MS` | Plazo por llamada, entre 50 y 5000 ms; predeterminado 3000 ms. |

Producción exige `amqps:` para TLS. No registrar ni versionar credenciales. La integración no crea datos de demostración automáticamente. En la configuración actual, una cadena de espacios no equivale a variable vacía y provoca error de configuración.

## Interfaz y límites

No se implementan suscripciones GraphQL. Cuando la interfaz consuma las notificaciones, la consulta periódica debe ejecutarse cada 5–10 segundos mientras la vista esté visible y detenerse al ocultarla, salir de la vista o recibir un error GraphQL. El manejo visual de errores y la continuidad de consultas corresponde a la interfaz. La consulta por páginas usa `first` entre 1 y 100, predeterminado 20. El BFF no modifica la respuesta `MarkNotificationRead` del servicio Tracking.

## Verificación local

El 27 de noviembre de 2026 se verificó el código de SR-T018 en Docker:

- Compilación, esquema y ejemplos válidos; 305 pruebas del BFF aprobadas en 22 suites.
  Cobertura de líneas del BFF: 97,50 %.
- Recorrido HTTP/GraphQL → AMQP → Tracking → PostgreSQL aprobado: cinco operaciones,
  normalización, paginación, llamadas repetidas y aislamiento entre sujetos, incluso ante
  una cabecera de identidad falsificada. Incluye notificaciones con dominio nulo.
- Timeout aprobado con RabbitMQ activo y Tracking detenido: se observó la petición
  en la cola sin consumidores y se recibió `TIMEOUT` al vencer el plazo.
- Tracking: 102 pruebas unitarias y 27 de integración aprobadas; cobertura de líneas
  unitaria de 74,76 %. Incluyen consulta privada por ID y deduplicación persistente.

El recorrido utiliza broker, servicio Tracking y PostgreSQL reales. El gateway de cuentas
es un doble identificado y los eventos de análisis son datos sintéticos publicados para
la prueba. La firma y validación JWT del BFF se ejecutan normalmente. Comandos reproducibles
y responsabilidades de cada suite en [tests/tracking/README.md](../tests/tracking/README.md).
