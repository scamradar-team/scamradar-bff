import amqplib from 'amqplib';
import type { Channel, ChannelModel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import { createApplication } from '../../src/application';
import { loadConfig } from '../../src/config';
import { fakeAccounts } from '../support/auth-fixtures';
import { TokenService } from '../../src/security/token.service';
import request from 'supertest';

export const RPC_QUEUE = 'tracking.rpc';
const EVENTS_EXCHANGE = 'scamradar.events';
const EVENTS_KEY = 'analysis.completed.v1';

export interface GraphqlResponse {
  data?: Record<string, any>;
  errors?: Array<{ message: string; extensions: { code?: string } }>;
}

export function testIdentity(id = randomUUID()) {
  return { id, email: `${id}@example.test`, role: 'USER' as const };
}

export async function startBff(timeoutMs = 3000) {
  const config = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    JWT_SECRET: required('TEST_JWT_SECRET'),
    TRACKING_AMQP_URL: required('TRACKING_AMQP_URL'),
    TRACKING_RPC_TIMEOUT_MS: String(timeoutMs),
  });
  const runtime = await createApplication(config, fakeAccounts());
  const tokens = new TokenService(config);
  return {
    tokenFor: (account: ReturnType<typeof testIdentity>) => tokens.issue(account).accessToken,
    query: (document: string, variables: Record<string, unknown>, token: string, identityHeader?: string) => {
      let call = request(runtime.app.getHttpServer()).post('/graphql')
        .set('authorization', `Bearer ${token}`);
      if (identityHeader) call = call.set('x-scamradar-identity', identityHeader);
      return call.send({ query: document, variables }).then((response) => response);
    },
    close: () => runtime.close(),
  };
}

export async function waitForTrackingConsumer(timeoutMs = 60000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let connection: ChannelModel | undefined;
    let channel: Channel | undefined;
    try {
      connection = await amqplib.connect(required('TRACKING_AMQP_URL'));
      connection.on('error', () => undefined);
      channel = await connection.createChannel();
      channel.on('error', () => undefined);
      if ((await channel.checkQueue(RPC_QUEUE)).consumerCount > 0) return;
    } catch {
      await channel?.close().catch(() => undefined);
    } finally {
      await connection?.close().catch(() => undefined);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('El consumidor RPC de tracking no quedó disponible a tiempo.');
}

export async function publishAnalysisEvent(subjectId: string, domain: string | null): Promise<void> {
  const connection = await amqplib.connect(required('TRACKING_AMQP_URL'));
  const channel = await connection.createConfirmChannel();
  const event = {
    eventId: randomUUID(),
    eventType: 'AnalysisCompleted',
    schemaVersion: 1,
    occurredAt: new Date().toISOString(),
    correlationId: randomUUID(),
    payload: { analysisId: randomUUID(), caseId: randomUUID(), subjectId, domain },
  };
  try {
    await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
    channel.publish(EVENTS_EXCHANGE, EVENTS_KEY, Buffer.from(JSON.stringify(event)), {
      persistent: true,
      contentType: 'application/json',
      messageId: event.eventId,
      type: event.eventType,
      correlationId: event.correlationId,
    });
    await channel.waitForConfirms();
  } finally {
    await channel.close();
    await connection.close();
  }
}

export async function waitForValue<T>(
  read: () => Promise<T>,
  ready: (value: T) => boolean,
  timeoutMs = 12000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await read();
    if (ready(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('La lectura GraphQL no alcanzó el estado esperado.');
}

export async function openRpcQueueInspector() {
  const connection = await amqplib.connect(required('TRACKING_AMQP_URL'));
  const channel = await connection.createChannel();
  return {
    stats: () => channel.checkQueue(RPC_QUEUE),
    close: async () => { await channel.close(); await connection.close(); },
  };
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable ${name} para la integración de tracking.`);
  return value;
}
