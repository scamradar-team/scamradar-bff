# Pruebas de seguimiento

Usan `support/amqp-double.ts`, un broker simulado identificado; no acreditan integración real
(esa evidencia está en `integration/tracking-real.int-spec.ts`).

- `rpc-client.test.ts`: sobre v1, propiedades AMQP, reutilización de conexión, traducción de errores,
  timeout sin reintento, respuestas tardías/duplicadas/ajenas, sobres inválidos, mensajes sin destino,
  publicación rechazada, reconexión tras caída y cierre.
- `gateway.test.ts`: payload de cada operación, transformación de respuestas, validación de entradas
  sin publicar, respuestas fuera de contrato, enrutamiento en `ServiceOperations` y variables de entorno.
- `http.test.ts`: recorrido GraphQL completo; la identidad enviada sale del JWT aunque el cliente
  envíe cabeceras falsas, y sin sesión no se abre conexión al broker.

`support/amqp-double.ts`: `fakeBroker(responder?)` retorna canal, conexiones y `connector`;
`answer(data)` responde con datos fijos o calculados; `okReply`/`errorReply` arman sobres de respuesta.
