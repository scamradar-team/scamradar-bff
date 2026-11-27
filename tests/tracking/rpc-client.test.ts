import { describe, expect, test } from '@jest/globals';
import { AmqpRpcClient, RPC_EXCHANGE, RPC_ROUTING_KEY } from '../../src/tracking/amqp-rpc.client';
import { privateContext } from '../support/services-fixtures';
import { answer, errorReply, fakeBroker, okReply, type Responder } from '../support/amqp-double';

const endpoint = { url: 'amqp://bff:clave@rabbitmq:5672', timeoutMs: 5000 };
function setup(responder?: Responder) {
  const broker = fakeBroker(responder);
  return { ...broker, client: new AmqpRpcClient(endpoint, broker.connector) };
}
const code = (promise: Promise<unknown>) => promise.then(() => 'OK', (error: { extensions?: { code?: string } }) => error.extensions?.code);
const shortContext = (ms = 40) => ({ ...privateContext(), deadline: Date.now() + ms });

describe('sobre de petición', () => {
  test('respeta el contrato v1 y reutiliza la conexión', async () => {
    const { client, channel, connector } = setup(answer({ ok: true }));
    const context = privateContext();
    await expect(client.request('FollowDomain', { domain: 'tienda.example.test' }, context)).resolves.toEqual({ ok: true });
    await client.request('ListFollowedDomains', {}, context);
    const [first] = channel.published;
    expect(first.exchange).toBe(RPC_EXCHANGE);
    expect(first.routingKey).toBe(RPC_ROUTING_KEY);
    expect(first.options).toMatchObject({ messageId: first.body.requestId, correlationId: first.body.requestId,
      replyTo: 'amq.gen-reply', mandatory: true, contentType: 'application/json' });
    expect(first.body).toMatchObject({ schemaVersion: 1, operation: 'FollowDomain', correlationId: context.correlationId,
      payload: { domain: 'tienda.example.test' },
      identity: { subjectId: context.identity!.subjectId, role: 'USER', correlationId: context.correlationId, authVersion: 1 } });
    expect(Object.keys(first.body.identity as object).sort()).toEqual(['authVersion', 'correlationId', 'role', 'subjectId']);
    const deadline = Date.parse(first.body.deadlineAt as string);
    expect(deadline).toBeGreaterThan(Date.now());
    expect(deadline).toBeLessThanOrEqual(Date.now() + endpoint.timeoutMs);
    expect(new Set(channel.published.map((message) => message.body.requestId)).size).toBe(2);
    expect(connector).toHaveBeenCalledTimes(1);
  });
  test('sin identidad o con plazo vencido no publica', async () => {
    const { client, channel } = setup();
    expect(await code(client.request('X', {}, { ...privateContext(), identity: undefined }))).toBe('UNAUTHENTICATED');
    expect(await code(client.request('X', {}, { ...privateContext(), deadline: Date.now() - 1 }))).toBe('TIMEOUT');
    expect(channel.published).toHaveLength(0);
  });
});

describe('respuestas', () => {
  test.each([['NOT_FOUND', 'NOT_FOUND'], ['CONFLICT', 'CONFLICT'], ['BAD_USER_INPUT', 'BAD_USER_INPUT'],
    ['UNSUPPORTED_VERSION', 'INTERNAL_ERROR'], ['DESCONOCIDO', 'INTERNAL_ERROR']])('error %s → %s', async (raw, expected) => {
    const { client } = setup((message, channel) => channel.reply(message.options.correlationId, errorReply(message, raw)));
    expect(await code(client.request('X', {}, privateContext()))).toBe(expected);
  });
  test('timeout sin reintento automático; la respuesta tardía se descarta', async () => {
    const { client, channel } = setup();
    expect(await code(client.request('X', {}, shortContext()))).toBe('TIMEOUT');
    expect(client.pendingCount).toBe(0);
    expect(() => channel.reply(channel.published[0].options.correlationId, okReply(channel.published[0], {}))).not.toThrow();
    expect(channel.published).toHaveLength(1);
  });
  test('una respuesta duplicada o ajena no altera el resultado', async () => {
    const { client } = setup((message, channel) => {
      channel.reply('otro-id', okReply(message, { ajena: true }));
      channel.reply(undefined, okReply(message, { ajena: true }));
      channel.reply(message.options.correlationId, okReply(message, { primera: true }));
      channel.reply(message.options.correlationId, okReply(message, { segunda: true }));
    });
    await expect(client.request('X', {}, privateContext())).resolves.toEqual({ primera: true });
    expect(client.pendingCount).toBe(0);
  });
  test.each([
    ['JSON inválido', () => '{'],
    ['correlación distinta', (m: Parameters<Responder>[0]) => ({ ...okReply(m, {}), correlationId: 'otra' })],
    ['versión distinta', (m: Parameters<Responder>[0]) => ({ ...okReply(m, {}), schemaVersion: 2 })],
    ['data y error', (m: Parameters<Responder>[0]) => ({ ...okReply(m, {}), error: { code: 'X', retryable: false } })],
    ['sin data ni error', (m: Parameters<Responder>[0]) => ({ ...okReply(m, null) })],
    ['error sin formato', (m: Parameters<Responder>[0]) => ({ ...errorReply(m, 'X'), error: { code: 1 } })],
  ])('rechaza %s como SERVICE_UNAVAILABLE', async (_name, body) => {
    const { client } = setup((message, channel) => channel.reply(message.options.correlationId, body(message)));
    expect(await code(client.request('X', {}, privateContext()))).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('fallos del broker', () => {
  test('mensaje sin destino o publicación rechazada', async () => {
    const unroutable = setup((message, channel) => channel.emit('return', { properties: { correlationId: message.options.correlationId } }));
    expect(await code(unroutable.client.request('X', {}, privateContext()))).toBe('SERVICE_UNAVAILABLE');
    const nack = setup();
    nack.channel.confirmError = new Error('nack');
    expect(await code(nack.client.request('X', {}, privateContext()))).toBe('SERVICE_UNAVAILABLE');
  });
  test('una conexión fallida se reintenta en la siguiente petición', async () => {
    const { client, connector } = setup(answer({ ok: true }));
    connector.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect(await code(client.request('X', {}, privateContext()))).toBe('SERVICE_UNAVAILABLE');
    await expect(client.request('X', {}, privateContext())).resolves.toEqual({ ok: true });
    expect(connector).toHaveBeenCalledTimes(2);
  });
  test('la caída de la conexión rechaza pendientes y reconecta; eventos antiguos se ignoran', async () => {
    const { client, models, connector, channel } = setup();
    const pending = code(client.request('X', {}, privateContext()));
    await new Promise((resolve) => setImmediate(resolve));
    models[0].emit('close');
    expect(await pending).toBe('SERVICE_UNAVAILABLE');
    channel.responder = answer({ ok: true });
    await expect(client.request('X', {}, privateContext())).resolves.toEqual({ ok: true });
    models[0].emit('error', new Error('tarde'));
    await expect(client.request('X', {}, privateContext())).resolves.toEqual({ ok: true });
    expect(connector).toHaveBeenCalledTimes(2);
  });
  test('un canal que no abre cierra la conexión', async () => {
    const { client, models, connector } = setup();
    connector.mockImplementationOnce(async () => {
      const model = { close: async () => { models.push(model as never); }, createConfirmChannel: async () => { throw new Error('canal'); } };
      return model as never;
    });
    expect(await code(client.request('X', {}, privateContext()))).toBe('SERVICE_UNAVAILABLE');
    expect(models).toHaveLength(1);
  });
  test('close rechaza pendientes, cierra la conexión y bloquea nuevas peticiones', async () => {
    const { client, models } = setup();
    const pending = code(client.request('X', {}, privateContext()));
    await new Promise((resolve) => setImmediate(resolve));
    await client.close();
    expect(await pending).toBe('SERVICE_UNAVAILABLE');
    expect(models[0].closed).toBe(1);
    expect(await code(client.request('X', {}, privateContext()))).toBe('SERVICE_UNAVAILABLE');
    await expect(new AmqpRpcClient(endpoint).close()).resolves.toBeUndefined();
  });
});
