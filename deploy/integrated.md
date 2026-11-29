# Entorno integral local (SR-T024)

Levanta en una sola red RabbitMQ persistente, tracking, analysis, reports, investigator y el
BFF, cada servicio con su PostgreSQL y credenciales propias. La web se levanta aparte.

| Archivo | Aporta |
| --- | --- |
| `compose.broker.yaml` | RabbitMQ 4.1 con volumen `rabbitmq-data` y red interna. |
| `compose.tracking.yaml` | tracking y `postgres-tracking` (migraciones Prisma al iniciar). |
| `compose.services.yaml` | analysis, reports (con migración previa `reports-migrate`), investigator, BFF y sus bases. |

## Preparación

1. Clonar los seis repositorios como carpetas hermanas (`scamradar-bff`, `scamradar-analysis`,
   `scamradar-reports`, `scamradar-tracking`, `scamradar-investigator`, `scamradar-web`). Si
   están en otra ruta, definir las variables `*_BUILD_CONTEXT`.
2. Copiar `integrated.env.example` fuera del repositorio y reemplazar cada `CHANGE_ME`. Las
   credenciales iniciales se aplican al crear los volúmenes; cambiarlas después no rota claves
   existentes (`down --volumes` borra los datos).
3. Generar las definiciones de RabbitMQ (un usuario por servicio con permisos mínimos) en la
   ruta indicada por `RABBITMQ_DEFINITIONS_FILE`:
   `python3 rabbitmq/definitions.py --env-file "$ENV" --output /ruta/privada/rabbitmq-definitions.json`.
   Repetirlo si cambia alguna clave AMQP y reiniciar el broker. Detalle en `rabbitmq/README.md`.

## Arranque

Desde `scamradar-bff/deploy`:

```bash
ENV=/ruta/privada/integrado.env
FILES="-f compose.broker.yaml -f compose.tracking.yaml -f compose.services.yaml"
docker compose --env-file "$ENV" -p scamradar-local $FILES up --build -d --wait
```

Después, en `scamradar-web`: `.env` con `VITE_GRAPHQL_URL=http://localhost:3000/graphql` y
`docker compose up --build`; abrir http://localhost:5173.

Solo el BFF publica un puerto (`127.0.0.1:3000`). El investigador comparte la red `edge` para
tener salida hacia el proveedor del modelo; sin `ANTHROPIC_API_KEY` las investigaciones terminan
en `FAILED` con `PROVIDER_UNAVAILABLE` y el análisis por reglas sigue disponible.

## Operación y diagnóstico

| Necesito | Comando (con `--env-file "$ENV" -p scamradar-local $FILES`) |
| --- | --- |
| Estado y salud | `docker compose ... ps` |
| Registros de un servicio | `docker compose ... logs --tail=50 tracking` |
| Colas, mensajes y consumidores | `docker compose ... exec rabbitmq rabbitmqctl list_queues name messages consumers` |
| Herramientas MCP descubiertas | `bash checks/mcp-check.sh "$ENV"` |
| Reinicio, reentrega y reconexión | `bash checks/broker-recovery.sh "$ENV"` |
| Detener conservando datos | `docker compose ... down` |

Síntomas frecuentes:

- `UNAUTHENTICATED` en GraphQL: un token no coincide entre servicios (`ANALYSIS_INTERNAL_TOKEN`,
  `REPORTS_INTERNAL_TOKEN`, `INVESTIGATOR_INTERNAL_TOKEN`).
- `SERVICE_UNAVAILABLE` en seguimiento: tracking sin consumidores en `tracking.rpc`. Tras un
  reinicio del broker, tracking reconecta solo (espera creciente hasta 30 s); revisar sus registros.
- Mensajes acumulados en `tracking.events.dlq`: eventos inválidos o que agotaron 3 reintentos.

## Persistencia y reentrega

`tracking.events` es una cola quorum durable: los eventos publicados con confirmación sobreviven
al reinicio del broker y se reentregan cuando tracking vuelve a consumir. Tracking confirma (`ack`)
solo después de persistir y deduplica por `eventId`, por lo que una reentrega no crea avisos
duplicados. `checks/broker-recovery.sh` comprueba estas garantías con servicios reales.

Los manifiestos de Kubernetes equivalentes están en `rabbitmq/`, `tracking/` e `investigator/`.
