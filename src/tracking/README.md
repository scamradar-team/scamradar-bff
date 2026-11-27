# Adaptador de seguimiento

Este módulo traduce las operaciones públicas de seguimiento del BFF a peticiones/respuestas AMQP v1 de `scamradar-tracking`. No consulta la base de Tracking ni incorpora una consulta GraphQL pública `GetNotification`.

## Archivos

- `config.ts`: `TrackingConfig` contiene URL AMQP y plazo. `loadTrackingConfig(env, production)` retorna configuración o `undefined` si la variable no está configurada; valida esquema AMQP, credenciales, puerto, plazo de 50 a 5000 ms y exige `amqps:` en producción. La configuración omitida desactiva el gateway real.
- `gateway.ts`: declara `TRACKING_GATEWAY` y el puerto `TrackingGateway.call(operation, payload, identity, deadline)`/`close()`. `UnavailableTrackingGateway` devuelve `SERVICE_UNAVAILABLE`; `createTrackingGateway(config)` crea el cliente real o el adaptador deshabilitado.
- `protocol.ts`: define `TrackingRequest` y `TrackingReply` v1. La identidad usa `IdentityContext`; las respuestas contienen exactamente `schemaVersion`, `requestId`, `correlationId`, `data` y `error`.
- `amqp-client.ts`: `AmqpTrackingClient.call(...)` valida presupuesto, genera `requestId`, prepara sobre y vencimiento, publica y retorna los datos o un error público. `close()` rechaza llamadas pendientes y cierra el transporte. La cola de respuesta admite hasta 100 solicitudes simultáneas.
- `amqp-connection.ts`: define los nombres del exchange `scamradar.rpc` y clave `tracking.request.v1`; Tracking crea la topología durable. `AmqpConnection.ensureReady(onReply,onReturn)` conecta, abre canal con confirmación, crea cola exclusiva temporal y consume respuestas; `close()` elimina la cola y cierra canal/conexión. Al perderse conexión, invalida las llamadas activas; una solicitud posterior puede abrir otra conexión.
- `amqp-replies.ts`: `parseTrackingReply(raw, requestId, identityCorrelationId)` analiza y comprueba la forma v1 y ambas correlaciones, traduce errores del proveedor y retorna `data`. JSON, sobre o correlaciones inválidas generan `SERVICE_UNAVAILABLE`.
- `input.ts`: `identifier`, `pageInput` y `domainInput` validan ID opaco, paginación y dominio GraphQL; devuelven payload seguro o `BAD_USER_INPUT`.
- `mapping.ts`: valida respuestas del proveedor. `followedDomain`, `notification`, `connection` y `unfollowedDomain` proyectan campos GraphQL; `markedRead` comprueba el ID de la respuesta y devuelve `readAt`. Respuestas incompatibles se convierten en `SERVICE_UNAVAILABLE`.
- `operations.ts`: `TrackingOperations.execute(operation,args,context)` requiere identidad y deadline y enruta las cinco operaciones GraphQL. `close()` delega el cierre del gateway. Para `markNotificationRead` hace primero `GetNotification` interno para validar propiedad y obtener el objeto, y después `MarkNotificationRead`; combina la notificación original con el nuevo `readAt`.

## Composición

`AppModule.configure` registra `TRACKING_GATEWAY` y `TrackingOperations`. `createSchema` instala los resolvers para los campos de seguimiento ya declarados y `createApplication.close()` espera el cierre del transporte. Los puntos de composición son compartidos con GraphQL y los demás gateways; no se debe crear un segundo esquema ni otro módulo de aplicación para este adaptador.

La identidad se obtiene del JWT autenticado por `AccessGuard`, no de argumentos GraphQL. El límite general de campos privados del BFF es 120 por minuto por sujeto. El flujo, configuración, errores y ejemplos están en [docs/tracking.md](../../docs/tracking.md).
