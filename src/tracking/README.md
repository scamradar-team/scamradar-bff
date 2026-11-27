# tracking/

Adaptador del BFF hacia `scamradar-tracking` mediante RabbitMQ (petición/respuesta). Las
operaciones, errores y frecuencia sugerida están en `docs/tracking.md`.

- `types.ts`: tipos públicos (`FollowedDomain`, `Notification`, `Connection<T>`…), la lista
  `TRACKING_FIELDS` de campos GraphQL atendidos, `isTrackingField(field)` y el puerto
  `TrackingGateway.execute(field, args, context)`. `UnavailableTrackingGateway` responde
  `SERVICE_UNAVAILABLE` cuando no hay conexión configurada.
- `config.ts`: `loadTrackingConnection(env, production)` lee `TRACKING_AMQP_URL` y
  `TRACKING_RPC_TIMEOUT_MS`; retorna `AmqpEndpoint` o `undefined` y lanza un error ante valores inválidos.
- `amqp-rpc.client.ts`: `AmqpRpcClient.request(operation, payload, context)` arma el sobre v1 con la
  identidad verificada, publica con confirmación y `mandatory`, espera la respuesta en una cola exclusiva
  y aplica el plazo. `close()` cierra la conexión. El `connector` opcional permite pruebas sin broker.
- `rpc-envelope.ts`: `parseReply(content, requestId, correlationId)` valida versión, correlación y
  exclusión `data`/`error`; `replyError(error)` traduce el código de tracking a `PublicError`.
- `validation.ts`: `domainInput`, `notificationId` y `listPayload` validan argumentos GraphQL antes de publicar.
- `mapping.ts`: `followedDomain`, `notification`, `notificationRead`, `unfollowResult` y `connection`
  validan la respuesta de tracking y la convierten a tipos GraphQL; ante datos fuera de contrato
  responden `SERVICE_UNAVAILABLE` sin exponer su contenido.
- `amqp-tracking.gateway.ts`: `AmqpTrackingGateway.execute(field, args, context)` une validación,
  operación AMQP y transformación para cada campo.

Conexiones: `services/operations.ts` crea el adaptador y enruta los campos; `graphql/schema.ts` aplica
`@access` antes de llegar aquí. Dependencia: `amqplib`.
