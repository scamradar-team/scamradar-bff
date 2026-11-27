import { describe, expect, test } from '@jest/globals';
import { AmqpRpcClient } from '../../src/tracking/amqp-rpc.client';
import { AmqpTrackingGateway } from '../../src/tracking/amqp-tracking.gateway';
import { loadTrackingConnection } from '../../src/tracking/config';
import { isTrackingField, UnavailableTrackingGateway, type TrackingField } from '../../src/tracking/types';
import { ServiceOperations } from '../../src/services/operations';
import { fakeServices, privateContext } from '../support/services-fixtures';
import { answer, fakeBroker, type ReplyData } from '../support/amqp-double';

const endpoint = { url: 'amqp://bff:clave@rabbitmq:5672', timeoutMs: 5000 };
const createdAt = '2026-11-26T12:00:00Z';
const notice = { id: 'n-1', type: 'ANALYSIS_COMPLETED', domain: null, caseId: 'case-1', message: 'Análisis listo.', createdAt, readAt: null };
const page = (nodes: unknown[], endCursor: string | null = null) => ({ nodes, pageInfo: { endCursor, hasNextPage: endCursor !== null } });
function setup(data: ReplyData) {
  const broker = fakeBroker(answer(data));
  return { ...broker, gateway: new AmqpTrackingGateway(endpoint, new AmqpRpcClient(endpoint, broker.connector)) };
}
const code = (promise: Promise<unknown>) => promise.then(() => 'OK', (error: { extensions?: { code?: string } }) => error.extensions?.code);

describe('operaciones', () => {
  test('followDomain y unfollowDomain envían solo el dominio', async () => {
    const { gateway, channel } = setup((message) => message.body.operation === 'FollowDomain'
      ? { id: 'f-1', domain: 'tienda.example.test', createdAt } : { domain: 'tienda.example.test', removed: false });
    await expect(gateway.execute('followDomain', { input: { domain: '  Tienda.Example.test ' } }, privateContext()))
      .resolves.toEqual({ id: 'f-1', domain: 'tienda.example.test', createdAt: '2026-11-26T12:00:00.000Z' });
    await expect(gateway.execute('unfollowDomain', { input: { domain: 'tienda.example.test' } }, privateContext()))
      .resolves.toEqual({ domain: 'tienda.example.test', removed: false });
    expect(channel.published.map((message) => [message.body.operation, message.body.payload])).toEqual([
      ['FollowDomain', { domain: 'Tienda.Example.test' }], ['UnfollowDomain', { domain: 'tienda.example.test' }]]);
  });
  test('listados con página, cursor y filtro de no leídas', async () => {
    const { gateway, channel } = setup((message) => message.body.operation === 'ListNotifications'
      ? page([notice], 'cursor-2') : page([{ id: 'f-1', domain: 'tienda.example.test', createdAt }]));
    const followed = await gateway.execute('followedDomains', {}, privateContext());
    expect(followed).toEqual({ nodes: [{ id: 'f-1', domain: 'tienda.example.test', createdAt: '2026-11-26T12:00:00.000Z' }],
      pageInfo: { endCursor: null, hasNextPage: false } });
    const notices = await gateway.execute('notifications', { page: { first: 5, after: 'cursor-1' }, unreadOnly: true }, privateContext());
    expect(notices).toEqual({ nodes: [{ ...notice, createdAt: '2026-11-26T12:00:00.000Z' }], pageInfo: { endCursor: 'cursor-2', hasNextPage: true } });
    expect(channel.published.map((message) => message.body.payload)).toEqual([
      { page: { first: 20 } }, { page: { first: 5, after: 'cursor-1' }, unreadOnly: true }]);
  });
  test('markNotificationRead devuelve el primer readAt', async () => {
    const { gateway, channel } = setup({ id: 'n-1', readAt: createdAt });
    await expect(gateway.execute('markNotificationRead', { id: 'n-1' }, privateContext()))
      .resolves.toEqual({ id: 'n-1', readAt: '2026-11-26T12:00:00.000Z' });
    expect(channel.published[0].body.payload).toEqual({ id: 'n-1' });
  });
});

describe('validación', () => {
  test.each<[TrackingField, object]>([
    ['followDomain', { input: { domain: '' } }], ['followDomain', { input: { domain: 'a'.repeat(254) } }],
    ['followDomain', { input: { domain: 'x.test', subjectId: 'otro' } }], ['unfollowDomain', { input: null }],
    ['markNotificationRead', { id: '' }], ['markNotificationRead', { id: 'x'.repeat(129) }],
    ['followedDomains', { page: { first: 0 } }], ['notifications', { page: { first: 101 } }],
    ['notifications', { unreadOnly: 'sí' }],
  ])('%s rechaza %j sin publicar', async (field, args) => {
    const { gateway, channel } = setup({});
    expect(await code(gateway.execute(field, args, privateContext()))).toBe('BAD_USER_INPUT');
    expect(channel.published).toHaveLength(0);
  });
  test.each<[TrackingField, object, ReplyData]>([
    ['followedDomains', { page: { first: 1 } }, page([{ id: 'a', domain: 'a.test', createdAt }, { id: 'b', domain: 'b.test', createdAt }])],
    ['followedDomains', {}, { nodes: [], pageInfo: { endCursor: null, hasNextPage: true } }],
    ['followedDomains', {}, { nodes: {}, pageInfo: {} }],
    ['notifications', {}, page([{ ...notice, type: 'OTRO' }])],
    ['notifications', {}, page([{ ...notice, createdAt: 'ayer' }])],
    ['notifications', {}, page([{ ...notice, message: 'x'.repeat(501) }])],
    ['followDomain', { input: { domain: 'a.test' } }, { id: '', domain: 'a.test', createdAt }],
    ['unfollowDomain', { input: { domain: 'a.test' } }, { domain: 'a.test', removed: 'no' }],
    ['markNotificationRead', { id: 'n-1' }, { id: 'n-1', readAt: null }],
  ])('%s trata respuestas fuera de contrato como SERVICE_UNAVAILABLE', async (field, args, data) => {
    const { gateway } = setup(data);
    expect(await code(gateway.execute(field, args, privateContext()))).toBe('SERVICE_UNAVAILABLE');
  });
  test('sin identidad falla cerrado y el adaptador sin configurar no está disponible', async () => {
    const { gateway, channel } = setup({});
    expect(await code(gateway.execute('followedDomains', {}, { ...privateContext(), identity: undefined }))).toBe('UNAUTHENTICATED');
    expect(await code(gateway.execute('desconocido' as TrackingField, {}, privateContext()))).toBe('SERVICE_UNAVAILABLE');
    expect(channel.published).toHaveLength(0);
    expect(await code(new UnavailableTrackingGateway().execute())).toBe('SERVICE_UNAVAILABLE');
    expect(isTrackingField('notifications')).toBe(true);
    expect(isTrackingField('domainReports')).toBe(false);
  });
});

describe('integración con el BFF', () => {
  test('ServiceOperations enruta seguimiento y cierra el adaptador', async () => {
    const tracking = { execute: async () => 'ok', close: async () => { closed = true; } };
    let closed = false;
    const operations = new ServiceOperations({ ...fakeServices(), tracking });
    await expect(operations.execute('notifications', {}, privateContext())).resolves.toBe('ok');
    await operations.close();
    expect(closed).toBe(true);
    const missing = new ServiceOperations(fakeServices());
    expect(await code(missing.execute('followedDomains', {}, privateContext()) as Promise<unknown>)).toBe('SERVICE_UNAVAILABLE');
  });
  test('configuración por variables de entorno', () => {
    expect(loadTrackingConnection({}, false)).toBeUndefined();
    expect(loadTrackingConnection({ TRACKING_AMQP_URL: '', TRACKING_RPC_TIMEOUT_MS: '5000' }, false)).toBeUndefined();
    expect(loadTrackingConnection({ TRACKING_AMQP_URL: 'amqp://bff:clave@rabbitmq:5672' }, false))
      .toEqual({ url: 'amqp://bff:clave@rabbitmq:5672', timeoutMs: 5000 });
    expect(loadTrackingConnection({ TRACKING_AMQP_URL: 'amqps://bff:clave@rabbitmq', TRACKING_RPC_TIMEOUT_MS: '2000' }, true))
      .toEqual({ url: 'amqps://bff:clave@rabbitmq', timeoutMs: 2000 });
    for (const env of [{ TRACKING_AMQP_URL: 'no es url' }, { TRACKING_AMQP_URL: 'http://bff:clave@rabbitmq' },
      { TRACKING_AMQP_URL: 'amqp://rabbitmq' },
      { TRACKING_AMQP_URL: 'amqp://bff:clave@rabbitmq', TRACKING_RPC_TIMEOUT_MS: '100' }]) {
      expect(() => loadTrackingConnection(env, false)).toThrow('seguimiento');
    }
    expect(() => loadTrackingConnection({ TRACKING_AMQP_URL: 'amqp://bff:clave@rabbitmq' }, true)).toThrow('seguimiento');
  });
});
