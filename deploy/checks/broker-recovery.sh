#!/usr/bin/env bash
# Comprueba con RabbitMQ y tracking reales: persistencia ante reinicio del broker, reentrega,
# deduplicación por eventId, cola de errores y reconexión automática de tracking.
# Uso (desde scamradar-bff/deploy): bash checks/broker-recovery.sh /ruta/privada/integrado.env
set -euo pipefail
ENV_FILE=${1:?Indica el archivo de variables privado (ver integrated.env.example).}
cd "$(dirname "$0")/.."
set -a; . "$ENV_FILE"; set +a
PROJECT=${PROJECT:-scamradar-local}
# Git Bash en Windows: no reescribir rutas de contenedor (/checks) y montar con ruta C:/...
export MSYS_NO_PATHCONV=1
HOST_DIR=$(pwd -W 2>/dev/null || pwd)

compose() { docker compose --env-file "$ENV_FILE" -p "$PROJECT" -f compose.broker.yaml -f compose.tracking.yaml "$@"; }
check() {
  compose run --rm --no-deps -T -v "$HOST_DIR/checks:/checks:ro" -e NODE_PATH=/app/node_modules \
    -e AMQP_URL="amqp://$RABBITMQ_USER:$RABBITMQ_PASSWORD@rabbitmq:5672" tracking node /checks/amqp-check.cjs "$@"
}
expect() { if [ "$1" = "$2" ]; then echo "OK   $3 = $1"; else echo "FALLA $3 = $1 (esperado $2)"; exit 1; fi; }
consumers() { compose exec -T rabbitmq rabbitmqctl -q list_queues name consumers | awk -v q="$1" '$1==q {print $2}'; }
wait_tracking() {
  for _ in $(seq 1 60); do
    if [ "$(consumers tracking.rpc)" = "1" ] && [ "$(consumers tracking.events)" = "1" ]; then return 0; fi
    sleep 2
  done
  echo "FALLA tracking no volvió a consumir en 120 s"; compose logs --tail=30 tracking; exit 1
}

SUBJECT="check-$(date +%s)-$RANDOM"
DOMAIN="recuperacion-$RANDOM.example.test"

echo "== Levantando broker y tracking"
compose up --build -d --wait rabbitmq postgres-tracking
compose up --build -d tracking
wait_tracking
DLQ_BEFORE=$(check queue tracking.events.dlq)

echo "== 1. Petición/respuesta y evento normal"
check follow "$SUBJECT" "$DOMAIN"
check publish-report "$DOMAIN"
sleep 3
expect "$(check notifications "$SUBJECT" "$DOMAIN")" 1 "avisos"

echo "== 2. Eventos con tracking detenido: duplicado e inválido"
compose stop tracking
check publish-report "$DOMAIN" 2
check publish-invalid
expect "$(check queue tracking.events)" 3 "mensajes en tracking.events"

echo "== 3. Reinicio del broker: los mensajes confirmados se conservan"
compose restart rabbitmq
compose up -d --wait rabbitmq
expect "$(check queue tracking.events)" 3 "mensajes tras reiniciar RabbitMQ"

echo "== 4. Reentrega: el duplicado genera un solo aviso y el inválido va a la cola de errores"
compose start tracking
wait_tracking
sleep 3
expect "$(check notifications "$SUBJECT" "$DOMAIN")" 2 "avisos"
expect "$(check queue tracking.events)" 0 "pendientes en tracking.events"
expect "$(( $(check queue tracking.events.dlq) - DLQ_BEFORE ))" 1 "nuevos en tracking.events.dlq"

echo "== 5. Reconexión: reiniciar RabbitMQ con tracking en marcha"
compose restart rabbitmq
compose up -d --wait rabbitmq
wait_tracking
check publish-report "$DOMAIN"
sleep 3
expect "$(check notifications "$SUBJECT" "$DOMAIN")" 3 "avisos tras reconectar"
echo "== Comprobación completa"
