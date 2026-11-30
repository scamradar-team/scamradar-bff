# Comprobaciones locales (SR-T024)

Scripts para verificar el entorno integrado con servicios reales. Requieren Docker y Bash
(Linux, macOS, WSL o Git Bash) y el archivo privado de variables descrito en
`../integrated.env.example`. No usan dobles ni publican puertos del broker.

- `amqp-check.cjs`: cliente mínimo del contrato v1 de tracking con `amqplib`. Comandos:
  `follow <sujeto> <dominio>` (FollowDomain), `notifications <sujeto> <dominio>` (cantidad de avisos
  del dominio), `publish-report <dominio> [veces]` (ReportValidated persistente con confirmación,
  repitiendo el mismo `eventId`), `publish-invalid` (evento inválido) y `queue <nombre>` (mensajes
  listos). Lee `AMQP_URL`. Se ejecuta dentro de la imagen de tracking con `NODE_PATH=/app/node_modules`.
- `broker-recovery.sh <env>`: levanta broker y tracking y comprueba, en orden: petición/respuesta,
  persistencia de mensajes confirmados ante reinicio de RabbitMQ, reentrega con un duplicado que
  produce un solo aviso, evento inválido en `tracking.events.dlq` y reconexión automática de
  tracking tras reiniciar el broker con el servicio en marcha. Termina con código 1 ante cualquier falla.
- `mcp-check.sh <env>`: con el entorno integrado levantado, consulta `/health/dependencies` dentro
  del contenedor de investigator y exige las seis herramientas MCP descubiertas por HTTP.

Variable opcional: `PROJECT` (nombre del proyecto Compose; por defecto `scamradar-local`).

## Verificación del 30/11/2026

Ejecución local con Docker Linux arm64, en un proyecto Compose descartable, con credenciales
aleatorias generadas para la prueba y volúmenes nuevos. Al terminar se eliminaron contenedores,
volúmenes, redes y el archivo de variables. Revisiones: BFF `4477bc2`, tracking `0f2226a`,
analysis `7484167`, reports `46f9f6f` e investigator `b95c1b0`.

`broker-recovery.sh` terminó con código 0 y aprobó sus siete comprobaciones:

| Paso | Resultado |
| --- | --- |
| Petición/respuesta y evento normal | 1 aviso |
| Eventos publicados con tracking detenido (duplicado e inválido) | 3 mensajes en `tracking.events` |
| Reinicio de RabbitMQ | se conservan los 3 mensajes confirmados |
| Reentrega al volver tracking | 2 avisos: el duplicado no generó un aviso extra |
| Cola principal tras la reentrega | 0 pendientes |
| Evento inválido | 1 mensaje nuevo en `tracking.events.dlq` |
| Reinicio del broker con tracking en marcha | reconexión automática y 3 avisos |

Con el entorno integral completo levantado (`up --wait`, todos los servicios sanos),
`mcp-check.sh` encontró las seis herramientas MCP por Streamable HTTP en la red integrada.
El estado de investigator fue `degraded` solo porque esta ejecución no configuró una clave
del proveedor del modelo; eso no afecta al descubrimiento de herramientas.

### Investigación completa con proveedor real

Con el mismo entorno integral, `LLM_PROVIDER=gemini`, `gemini-3.5-flash-lite` en nivel gratuito
y `MAX_CONCURRENT_INVESTIGATIONS=1`, un recorrido GraphQL con cuenta temporal (registro, caso,
análisis, `startInvestigation` y consulta periódica de `investigation`) terminó en `COMPLETED`
con informe y dos evidencias citadas. La primera ejecución detectó que investigator guardaba el
nombre de la herramienta como `source` de la evidencia y el BFF rechazaba el informe; tras
restringir `source` a `analysis`/`reports` en investigator el recorrido pasó. No se registraron
la clave ni el texto generado.
