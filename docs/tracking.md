# Seguimiento y avisos · SR-T018

El BFF consulta a `scamradar-tracking` por RabbitMQ con petición/respuesta, usando el
contrato v1 de `scamradar-tracking/contracts` (sin el sobre privado de `@nestjs/microservices`).
El temporizador y la pantalla que consultan periódicamente pertenecen a SR-T013 (web).

## Operaciones

| GraphQL | AMQP | Payload enviado | Resultado |
| --- | --- | --- | --- |
| `followDomain(input)` | `FollowDomain` | `{ domain }` | `FollowedDomain`; idempotente por usuario y dominio. |
| `unfollowDomain(input)` | `UnfollowDomain` | `{ domain }` | `{ domain, removed }`; `removed: false` si no existía. |
| `followedDomains(page)` | `ListFollowedDomains` | `{ page }` | Página de dominios seguidos. |
| `notifications(page, unreadOnly)` | `ListNotifications` | `{ page, unreadOnly }` | Página de avisos, del más reciente al más antiguo. |
| `markNotificationRead(id)` | `MarkNotificationRead` | `{ id }` | `{ id, readAt }`; conserva el primer `readAt`. |

La identidad (`subjectId`, `role`) sale siempre del JWT verificado y viaja en el sobre;
ningún argumento GraphQL acepta un propietario. Tracking filtra cada operación por ese sujeto:
un aviso ajeno responde `NOT_FOUND`, igual que uno inexistente.
Tracking normaliza el dominio (minúsculas, IDNA, sin punto final); el BFF solo limita tipo y tamaño.

### Cambios del contrato GraphQL (acordados con el responsable del BFF)

- `Notification` agrega `type` (`ANALYSIS_COMPLETED` | `DOMAIN_REPORT_VALIDATED`) y `caseId`;
  `domain` pasa a ser opcional porque los avisos de análisis pueden no tener dominio.
- `markNotificationRead` devuelve `NotificationReadPayload { id, readAt }`, que es lo que
  tracking responde; antes declaraba `Notification` completo, que el servicio no entrega.
- `notifications` acepta `unreadOnly: Boolean = false` para contar avisos pendientes.

## Mensajería

- Exchange `scamradar.rpc` (direct), routing key `tracking.request.v1`; la topología la declara tracking.
- `message_id = correlation_id = requestId` (UUID nuevo por petición); `reply_to` es una cola
  exclusiva y temporal del BFF; `correlationId` del sobre es el `x-correlation-id` de la solicitud HTTP.
- Confirmación de publicación y `mandatory`: si el broker rechaza o no enruta el mensaje, la
  respuesta es `SERVICE_UNAVAILABLE` sin esperar el timeout.
- `deadlineAt` y `expiration` usan el menor entre el plazo HTTP (10 s) y `TRACKING_RPC_TIMEOUT_MS`.
- No hay reintentos automáticos. Respuestas tardías, duplicadas o con correlación desconocida se descartan.
- Si la conexión cae, las peticiones pendientes fallan con `SERVICE_UNAVAILABLE` y la siguiente
  petición reconecta. La reconexión proactiva del broker queda en SR-T024.

| Error de tracking | Código GraphQL |
| --- | --- |
| `BAD_USER_INPUT`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT` | Mismo código. |
| `SERVICE_UNAVAILABLE` | `SERVICE_UNAVAILABLE` (reintentable). |
| `UNSUPPORTED_OPERATION`, `UNSUPPORTED_VERSION`, `INTERNAL_ERROR` | `INTERNAL_ERROR`. |
| Sin respuesta dentro del plazo | `TIMEOUT` (reintentable). |
| Respuesta fuera de contrato | `SERVICE_UNAVAILABLE`. |

## Frecuencia de consulta sugerida para web (SR-T013)

| Consulta | Cuándo | Frecuencia |
| --- | --- | --- |
| `notifications(unreadOnly: true, page: { first: 20 })` | Contador de avisos con sesión activa y pestaña visible. | Cada 30 s. |
| `notifications(page: { first: 20 })` | Pantalla de avisos abierta. | Cada 15 s mientras esté visible. |
| `followedDomains` | Al abrir la pantalla de seguimiento y tras seguir o dejar de seguir. | Bajo demanda, sin intervalo. |

Pausar la consulta cuando la pestaña está oculta (`document.visibilityState`). Ante `TIMEOUT`,
`SERVICE_UNAVAILABLE` o `RATE_LIMITED`, duplicar el intervalo hasta un máximo de 2 min y volver
al normal tras una respuesta correcta. Con 120 solicitudes por minuto por usuario, estos
intervalos dejan margen amplio. Las suscripciones GraphQL no forman parte del alcance.

## Configuración

| Variable | Descripción |
| --- | --- |
| `TRACKING_AMQP_URL` | `amqp://usuario:clave@host:5672`; en producción se exige `amqps://`. Sin ella, estas operaciones responden `SERVICE_UNAVAILABLE`. |
| `TRACKING_RPC_TIMEOUT_MS` | Plazo por petición, entre 500 y 9000 ms (5000 por defecto). |

La URL contiene credenciales: se lee del entorno y nunca se registra.

## Verificación

- `npm test`: `tests/tracking/` prueba el cliente y el adaptador con un broker simulado identificado.
- `npm run test:tracking-real`: con `TRACKING_TEST_AMQP_URL` apuntando a un RabbitMQ con
  scamradar-tracking y su PostgreSQL en ejecución. Verifica respuesta, idempotencia, aislamiento
  entre usuarios, evento duplicado con un solo aviso, primer `readAt` conservado y timeout.
