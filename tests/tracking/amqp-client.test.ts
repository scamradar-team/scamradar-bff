import { EventEmitter } from 'node:events';
import type { ConfirmChannel } from 'amqplib';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import type { IdentityContext } from '../../src/security/identity';
import { AmqpTrackingClient, type AmqpTransport } from '../../src/tracking/amqp-client';
import type { TrackingRequest } from '../../src/tracking/protocol';

const identity: IdentityContext = { subjectId: 'user-1', role: 'USER', correlationId: '8d89b12a-6c6c-42f1-99d5-07e386c9881a', authVersion: 1 };

class FakeTransport extends EventEmitter implements AmqpTransport {
  readonly replyTo = 'private.reply';
  readonly channel = new EventEmitter() as ConfirmChannel;
  onReply?: (content: Buffer, correlationId: string) => void;
  onReturn?: (correlationId: string) => void;
  onFailure?: () => void;
  sent: Array<{ exchange: string; routingKey: string; body: TrackingRequest; options: Record<string, unknown> }> = [];
  closed = false;
  confirmError?: Error;

  async ensureReady(onReply: (content: Buffer, correlationId: string) => void, onReturn: (id: string) => void): Promise<ConfirmChannel> {
    this.onReply = onReply;
    this.onReturn = onReturn;
    this.channel.publish = ((exchange: string, routingKey: string, content: Buffer, options: Record<string, unknown>, confirm: (error?: Error | null) => void) => {
      this.sent.push({ exchange, routingKey, body: JSON.parse(content.toString()) as TrackingRequest, options });
      queueMicrotask(() => confirm(this.confirmError));
      return true;
    }) as ConfirmChannel['publish'];
    return this.channel;
  }

  async close(): Promise<void> { this.closed = true; }
  answer(body: object, correlationId: string): void {
    this.onReply?.(Buffer.from(JSON.stringify(body)), correlationId);
  }
  fail(): void { this.onFailure?.(); }
}

describe('AmqpTrackingClient', () => {
  let transport: FakeTransport;
  let client: AmqpTrackingClient;
  beforeEach(() => {
    transport = new FakeTransport();
    client = new AmqpTrackingClient({ url: 'amqp://hidden', timeoutMs: 1000 }, (onFailure) => {
      transport.onFailure = onFailure;
      return transport;
    });
  });
  afterEach(async () => { await client.close(); });

  it('envía identidad confiable, correlation ids y espera una respuesta v1 válida', async () => {
    const result = client.call('FollowDomain', { domain: 'shop.example' }, identity, Date.now() + 700);
    await until(() => transport.sent.length === 1);
    const sent = transport.sent[0];
    expect(sent).toMatchObject({ exchange: 'scamradar.rpc', routingKey: 'tracking.request.v1' });
    expect(sent.body).toMatchObject({ schemaVersion: 1, operation: 'FollowDomain', correlationId: identity.correlationId, identity });
    expect(sent.body.deadlineAt).toEqual(expect.any(String));
    expect(sent.options).toMatchObject({ messageId: sent.body.requestId, correlationId: sent.body.requestId,
      expiration: expect.stringMatching(/^\d+$/), replyTo: 'private.reply', mandatory: true });
    transport.answer(reply(sent.body.requestId, { followed: true }), sent.body.requestId);
    await expect(result).resolves.toEqual({ followed: true });
  });

  it('traduce códigos públicos sin propagar texto interno y rechaza sobres malformados', async () => {
    const business = client.call('FollowDomain', {}, identity, Date.now() + 500);
    await until(() => transport.sent.length === 1);
    const id = transport.sent[0].body.requestId;
    transport.answer({ ...reply(id, null), error: { code: 'FORBIDDEN', retryable: false } }, id);
    await expect(business).rejects.toMatchObject({ extensions: { code: 'FORBIDDEN' } });

    const malformed = client.call('FollowDomain', {}, identity, Date.now() + 500);
    await until(() => transport.sent.length === 2);
    const secondId = transport.sent[1].body.requestId;
    transport.answer({ ...reply(secondId, {}), secret: 'leak' }, secondId);
    await expect(malformed).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });

    const badId = client.call('FollowDomain', {}, identity, Date.now() + 500);
    await until(() => transport.sent.length === 3);
    const thirdId = transport.sent[2].body.requestId;
    transport.answer(reply('different-request', {}), thirdId);
    await expect(badId).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });

    const badVersion = client.call('FollowDomain', {}, identity, Date.now() + 500);
    await until(() => transport.sent.length === 4);
    const fourthId = transport.sent[3].body.requestId;
    transport.answer({ ...reply(fourthId, {}), schemaVersion: 2 }, fourthId);
    await expect(badVersion).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });
  });

  it('ignora respuestas ajenas y vence según el menor plazo disponible', async () => {
    const result = client.call('ListNotifications', {}, identity, Date.now() + 40);
    await until(() => transport.sent.length === 1);
    const id = transport.sent[0].body.requestId;
    transport.answer(reply(id, {}), 'unknown-request');
    await expect(result).rejects.toMatchObject({ extensions: { code: 'TIMEOUT' } });
    transport.answer(reply(id, {}), id);
  });

  it('correlaciona respuestas concurrentes y descarta duplicados tardíos', async () => {
    const first = client.call('FollowDomain', {}, identity, Date.now() + 700);
    const second = client.call('ListNotifications', {}, identity, Date.now() + 700);
    await until(() => transport.sent.length === 2);
    const firstId = transport.sent[0].body.requestId;
    const secondId = transport.sent[1].body.requestId;
    transport.answer(reply(secondId, { sequence: 2 }), secondId);
    transport.answer(reply(firstId, { sequence: 1 }), firstId);
    transport.answer(reply(firstId, { sequence: 99 }), firstId);
    await expect(Promise.all([first, second])).resolves.toEqual([{ sequence: 1 }, { sequence: 2 }]);
  });

  it('rechaza confirmaciones fallidas, mensajes devueltos y caídas sin reintentar', async () => {
    transport.confirmError = new Error('private broker detail');
    const confirmFailure = client.call('FollowDomain', {}, identity, Date.now() + 700);
    await until(() => transport.sent.length === 1);
    await expect(confirmFailure).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });

    transport.confirmError = undefined;
    const returned = client.call('FollowDomain', {}, identity, Date.now() + 700);
    await until(() => transport.sent.length === 2);
    const returnedId = transport.sent[1].body.requestId;
    transport.onReturn?.(returnedId);
    await expect(returned).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });

    const disconnected = client.call('FollowDomain', {}, identity, Date.now() + 700);
    await until(() => transport.sent.length === 3);
    transport.fail();
    await expect(disconnected).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });
  });

  it('limita concurrencia y limpia respuestas pendientes al cerrar', async () => {
    const calls = Array.from({ length: 100 }, () => client.call('FollowDomain', {}, identity, Date.now() + 5000));
    calls.forEach((call) => void call.catch(() => undefined));
    await expect(client.call('FollowDomain', {}, identity, Date.now() + 5000))
      .rejects.toMatchObject({ extensions: { code: 'RATE_LIMITED' } });
    await client.close();
    await expect(Promise.all(calls)).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });
    expect(transport.closed).toBe(true);
  });
});

function reply(requestId: string, data: Record<string, unknown> | null) {
  return { schemaVersion: 1, requestId, correlationId: identity.correlationId, data, error: null };
}

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 20 && !predicate(); attempt++) await new Promise((resolve) => setTimeout(resolve, 0));
  if (!predicate()) throw new Error('La solicitud no fue publicada.');
}
