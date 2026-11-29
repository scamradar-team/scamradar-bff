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

En Windows se ejecutan con Git Bash, desde `scamradar-bff/deploy` (en PowerShell:
`& "C:\Program Files\Git\bin\bash.exe" checks/broker-recovery.sh "C:/ruta/privada/integrado.env"`).
`deploy/.gitattributes` mantiene los `.sh` con fin de línea LF, y `broker-recovery.sh` desactiva la
conversión de rutas de Git Bash (`MSYS_NO_PATHCONV`) y monta `checks/` con la ruta de Windows.
