import { randomUUID } from 'node:crypto';
import { expect } from '@jest/globals';
import amqplib from 'amqplib';

const endpoint = process.env.BFF_TEST_URL ?? '';
if (!endpoint) throw new Error('La prueba requiere BFF_TEST_URL.');

export async function query(document: string, variables: object = {}, token = '') {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query: document, variables }), signal: AbortSignal.timeout(8000),
  });
  return response.json();
}

export async function register() {
  const result = await query('mutation($input:RegisterInput!){register(input:$input){accessToken account{id role}}}', {
    input: { email: `historial-${randomUUID()}@example.test`, password: `ClaveTemporal-${randomUUID()}` },
  });
  expect(result.errors).toBeUndefined();
  return result.data.register as { accessToken: string; account: { id: string; role: string } };
}

export async function createCase(token: string, offerText: string) {
  const result = await query('mutation($input:CreateCaseInput!){createCase(input:$input){id}}', {
    input: { offerText, declaredSeller: 'Vendedor de prueba' },
  }, token);
  expect(result.errors).toBeUndefined();
  return result.data.createCase.id as string;
}

export async function loginAdmin() {
  const password = process.env.TEST_ADMIN_PASSWORD;
  if (!password) throw new Error('La prueba requiere TEST_ADMIN_PASSWORD para la cuenta ADMIN sembrada.');
  const result = await query('mutation($input:LoginInput!){login(input:$input){accessToken account{id role}}}', {
    input: { email: 'admin-verification@example.test', password },
  });
  expect(result.errors).toBeUndefined();
  expect(result.data.login.account.role).toBe('ADMIN');
  return result.data.login.accessToken as string;
}

export async function waitReady() {
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    try {
      const result = await query('{me{id}}');
      if (result.errors?.[0]?.extensions?.code === 'UNAUTHENTICATED') return;
    } catch { /* Los servicios pueden seguir iniciando. */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('El BFF no inició a tiempo.');
}

/** Cola de prueba real: permite confirmar la publicación sin ejecutar Tracking. */
export async function openReportEventSink() {
  const url = process.env.TEST_AMQP_URL;
  if (!url) throw new Error('La prueba requiere TEST_AMQP_URL.');
  const connection = await amqplib.connect(url);
  const channel = await connection.createChannel();
  const queue = `verification.reports.${randomUUID()}`;
  try {
    await channel.assertExchange('scamradar.events', 'topic', { durable: true });
    await channel.assertQueue(queue, { durable: true });
    await channel.bindQueue(queue, 'scamradar.events', 'report.validated.v1');
  } catch (error) {
    await channel.close();
    await connection.close();
    throw error;
  }
  return {
    async read() {
      const message = await channel.get(queue, { noAck: false });
      if (!message) throw new Error('No llegó el evento del reporte validado.');
      const event = JSON.parse(message.content.toString());
      channel.ack(message);
      return event;
    },
    async close() {
      await channel.deleteQueue(queue);
      await channel.close();
      await connection.close();
    },
  };
}
