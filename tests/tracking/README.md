# Integración GraphQL con tracking

Esta carpeta cubre las operaciones de tracking del BFF. Las suites están en `tests/integration`: `tracking-real.int-spec.ts` valida el flujo funcional y `tracking-timeout.int-spec.ts` valida el timeout. `tracking-helpers.ts` levanta el BFF, firma JWT de prueba, comprueba readiness del consumidor, publica eventos confirmados y observa la cola RPC.

La prueba funcional usa RabbitMQ y el PostgreSQL reales de tracking. Comprueba identidad privada, suscripción normalizada e idempotente, cursores ligados al sujeto, avisos `AnalysisCompleted` con dominio presente o nulo y lectura idempotente. Publica eventos de análisis de prueba; no crea reportes.

`compose.tracking-test.yaml` agrega el contenedor BFF de comprobación a los servicios de `deploy/compose.broker.yaml` y `deploy/compose.tracking.yaml`. Configure `TEST_JWT_SECRET`, `TRACKING_AMQP_URL`, `TRACKING_POSTGRES_PASSWORD`, `TRACKING_DATABASE_URL`, `RABBITMQ_USER` y `RABBITMQ_PASSWORD` en un archivo local con acceso restringido. Configure también `TRACKING_BUILD_CONTEXT=../scamradar-tracking` para construir el repositorio vecino. Use credenciales temporales; no las incluya en Git.

Ejemplo desde la raíz del BFF, suponiendo variables cargadas en `verification.env`:

```sh
docker compose --project-directory . --env-file verification.env -p scamradar-tracking-real \
  -f deploy/compose.broker.yaml -f deploy/compose.tracking.yaml \
  -f compose.tracking-test.yaml up --build --abort-on-container-exit --exit-code-from checks
```

La prueba de timeout requiere conservar el volumen del broker y dejar tracking detenido mientras se ejecuta. Después de que la prueba funcional anterior termine correctamente (sin borrar volúmenes), arranque solo RabbitMQ:

```sh
docker compose --project-directory . --env-file verification.env -p scamradar-tracking-real \
  -f deploy/compose.broker.yaml -f deploy/compose.tracking.yaml \
  -f compose.tracking-test.yaml up -d --wait rabbitmq
docker compose --project-directory . --env-file verification.env -p scamradar-tracking-real \
  -f deploy/compose.broker.yaml -f deploy/compose.tracking.yaml \
  -f compose.tracking-test.yaml run --rm --no-deps checks npm run test:tracking-timeout
```

La suite de timeout confirma que no hay consumidor y que la petición llegó a la cola durable antes de esperar `TIMEOUT`. Al terminar ambas ejecuciones, retire el proyecto y sus volúmenes con `docker compose ... down -v`.

## Pruebas unitarias

- `config-mapping.test.ts`: valida configuración, entradas y proyección pública de respuestas.
- `operations.test.ts`: verifica delegación, identidad y lectura privada antes de marcar.
- `amqp-client.test.ts`: correlación, respuestas duplicadas/tardías, límites, confirmaciones y errores.
- `amqp-connection.test.ts`: conexión compartida, cierre durante apertura y reconexión.
- `replies.test.ts`: sobres inválidos, tamaño máximo y traducción de errores sin filtrar detalles.

Las pruebas se ejecutan en `docker build --target validation .`, junto con compilación,
validación del esquema y ejemplos. Los dobles de transporte de estas suites no sustituyen
las pruebas con broker de la sección anterior.
