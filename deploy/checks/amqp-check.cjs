'use strict';
/**
 * Comprobaciones AMQP contra RabbitMQ y scamradar-tracking reales (sin dobles).
 * Uso: AMQP_URL=amqp://usuario:clave@host:5672 node amqp-check.cjs <comando> [argumentos]
 *   follow <sujeto> <dominio>          FollowDomain por petición/respuesta.
 *   notifications <sujeto> <dominio>   Imprime cuántos avisos tiene el sujeto para ese dominio.
 *   publish-report <dominio> [veces]   Publica un ReportValidated persistente (mismo eventId N veces).
 *   publish-invalid                    Publica un evento inválido (debe terminar en la cola de errores).
 *   queue <nombre>                     Imprime los mensajes listos de una cola.
 * Dentro de la imagen de tracking: NODE_PATH=/app/node_modules (amqplib ya está instalado).
 */
const { randomUUID } = require('node:crypto');
const amqp = require('amqplib');

const url = process.env.AMQP_URL;
const TIMEOUT_MS = 5000;

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

async function rpc(connection, subjectId, operation, payload) {
  const channel = await connection.createChannel();
  const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true, durable: false });
  const requestId = randomUUID();
  const correlationId = randomUUID();
  const reply = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`sin respuesta de tracking para ${operation}`)), TIMEOUT_MS);
    channel.consume(queue, (message) => {
      if (!message || message.properties.correlationId !== requestId) return;
      clearTimeout(timer);
      resolve(JSON.parse(message.content.toString('utf8')));
    }, { noAck: true });
  });
  const body = {
    schemaVersion: 1, requestId, operation, correlationId,
    deadlineAt: new Date(Date.now() + TIMEOUT_MS).toISOString(),
    identity: { subjectId, role: 'USER', correlationId, authVersion: 1 }, payload,
  };
  channel.publish('scamradar.rpc', 'tracking.request.v1', Buffer.from(JSON.stringify(body)), {
    messageId: requestId, correlationId: requestId, replyTo: queue,
    contentType: 'application/json', expiration: String(TIMEOUT_MS),
  });
  try {
    const response = await reply;
    if (response.error) fail(`${operation} respondió ${response.error.code}`);
    return response.data;
  } finally {
    await channel.close().catch(() => undefined);
  }
}

async function publish(connection, body) {
  const channel = await connection.createConfirmChannel();
  channel.publish('scamradar.events', 'report.validated.v1', Buffer.from(body),
    { persistent: true, contentType: 'application/json' });
  await channel.waitForConfirms();
  await channel.close();
}

function reportValidated(eventId, domain) {
  return JSON.stringify({
    eventId, eventType: 'ReportValidated', schemaVersion: 1, occurredAt: new Date().toISOString(),
    correlationId: randomUUID(), payload: { reportId: `check-${eventId.slice(0, 8)}`, domain },
  });
}

async function main() {
  const [command, first, second] = process.argv.slice(2);
  if (!url) fail('define AMQP_URL');
  const connection = await amqp.connect(url);
  try {
    if (command === 'follow') {
      const data = await rpc(connection, first, 'FollowDomain', { domain: second });
      console.log(`siguiendo ${data.domain}`);
    } else if (command === 'notifications') {
      const data = await rpc(connection, first, 'ListNotifications', { page: { first: 100 } });
      console.log(data.nodes.filter((node) => node.domain === second).length);
    } else if (command === 'publish-report') {
      const eventId = randomUUID();
      const times = Number(second ?? 1);
      for (let i = 0; i < times; i += 1) await publish(connection, reportValidated(eventId, first));
      console.log(`publicado ${eventId} x${times}`);
    } else if (command === 'publish-invalid') {
      await publish(connection, '{"eventType":"ReportValidated","incompleto":true}');
      console.log('publicado evento inválido');
    } else if (command === 'queue') {
      const channel = await connection.createChannel();
      const { messageCount } = await channel.checkQueue(first);
      console.log(messageCount);
      await channel.close();
    } else {
      fail(`comando desconocido: ${command ?? '(vacío)'}`);
    }
  } finally {
    await connection.close().catch(() => undefined);
  }
}

main().catch((error) => fail(error.message));
