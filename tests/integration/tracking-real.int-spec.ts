import { afterAll, beforeAll, describe, expect, jest, test } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { connect, type ChannelModel } from 'amqplib';
import { AmqpRpcClient } from '../../src/tracking/amqp-rpc.client';
import { AmqpTrackingGateway } from '../../src/tracking/amqp-tracking.gateway';
import type { RequestContext } from '../../src/security/identity';
import type { Connection, FollowedDomain, Notification, NotificationRead, UnfollowResult } from '../../src/tracking/types';

// Requiere RabbitMQ y scamradar-tracking reales (con su PostgreSQL); no usa dobles.
jest.setTimeout(20000);
const url = process.env.TRACKING_TEST_AMQP_URL ?? '';
const endpoint = { url, timeoutMs: 5000 };
const domain = `sr-t018-${randomUUID().slice(0, 8)}.example.test`;
let gateway: AmqpTrackingGateway;
let publisher: ChannelModel;

function context(subjectId: string, ms = 8000): RequestContext {
  const correlationId = randomUUID();
  return { correlationId, deadline: Date.now() + ms, ip: '127.0.0.1',
    identity: { subjectId, role: 'USER', correlationId, authVersion: 1 } };
}
const owner = `owner-${randomUUID()}`;
const stranger = `stranger-${randomUUID()}`;
const code = (promise: Promise<unknown>) => promise.then(() => 'OK', (error: { extensions?: { code?: string } }) => error.extensions?.code);
async function publishReportValidated(eventId: string) {
  const channel = await publisher.createConfirmChannel();
  const event = { eventId, eventType: 'ReportValidated', schemaVersion: 1, occurredAt: new Date().toISOString(),
    correlationId: randomUUID(), payload: { reportId: `report-${randomUUID()}`, domain } };
  channel.publish('scamradar.events', 'report.validated.v1', Buffer.from(JSON.stringify(event)),
    { messageId: eventId, contentType: 'application/json', persistent: true });
  await channel.waitForConfirms();
  await channel.close();
}
async function waitNotifications(subjectId: string, expected: number): Promise<Connection<Notification>> {
  const limit = Date.now() + 8000;
  for (;;) {
    const page = await gateway.execute('notifications', { unreadOnly: true }, context(subjectId)) as Connection<Notification>;
    const matching = page.nodes.filter((node) => node.domain === domain);
    if (matching.length >= expected || Date.now() > limit) return { ...page, nodes: matching };
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

beforeAll(async () => {
  if (!url) throw new Error('Configura TRACKING_TEST_AMQP_URL para la prueba con broker real.');
  gateway = new AmqpTrackingGateway(endpoint);
  publisher = await connect(url);
});
afterAll(async () => { await gateway?.close(); await publisher?.close(); });

describe('seguimiento real por AMQP', () => {
  test('seguir es idempotente, el listado es privado y dejar de seguir informa si existía', async () => {
    const first = await gateway.execute('followDomain', { input: { domain: domain.toUpperCase() } }, context(owner)) as FollowedDomain;
    expect(first.domain).toBe(domain);
    const again = await gateway.execute('followDomain', { input: { domain } }, context(owner)) as FollowedDomain;
    expect(again.id).toBe(first.id);
    const mine = await gateway.execute('followedDomains', { page: { first: 100 } }, context(owner)) as Connection<FollowedDomain>;
    expect(mine.nodes.map((node) => node.domain)).toContain(domain);
    const theirs = await gateway.execute('followedDomains', {}, context(stranger)) as Connection<FollowedDomain>;
    expect(theirs.nodes).toEqual([]);
    expect(await code(gateway.execute('followDomain', { input: { domain: 'https://ruta/invalida' } }, context(owner))))
      .toBe('BAD_USER_INPUT');
  });

  test('un evento duplicado genera un solo aviso y marcarlo conserva el primer readAt', async () => {
    const eventId = randomUUID();
    await publishReportValidated(eventId);
    await publishReportValidated(eventId);
    const notices = await waitNotifications(owner, 1);
    expect(notices.nodes).toHaveLength(1);
    expect(notices.nodes[0]).toMatchObject({ type: 'DOMAIN_REPORT_VALIDATED', domain, readAt: null });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect((await waitNotifications(owner, 0)).nodes).toHaveLength(1);
    const id = notices.nodes[0].id;
    expect(await code(gateway.execute('markNotificationRead', { id }, context(stranger)))).toBe('NOT_FOUND');
    const read = await gateway.execute('markNotificationRead', { id }, context(owner)) as NotificationRead;
    const reread = await gateway.execute('markNotificationRead', { id }, context(owner)) as NotificationRead;
    expect(reread.readAt).toBe(read.readAt);
    expect((await waitNotifications(owner, 0)).nodes).toHaveLength(0);
    const strangerNotices = await gateway.execute('notifications', {}, context(stranger)) as Connection<Notification>;
    expect(strangerNotices.nodes).toEqual([]);
  });

  test('un plazo agotado responde TIMEOUT y el cliente sigue operativo', async () => {
    const isolated = new AmqpRpcClient(endpoint);
    await isolated.request('ListFollowedDomains', {}, context(owner));
    expect(await code(isolated.request('ListFollowedDomains', {}, context(owner, 3)))).toBe('TIMEOUT');
    await expect(isolated.request('ListFollowedDomains', {}, context(owner))).resolves.toHaveProperty('nodes');
    expect(isolated.pendingCount).toBe(0);
    await isolated.close();
  });

  test('dejar de seguir es idempotente', async () => {
    const removed = await gateway.execute('unfollowDomain', { input: { domain } }, context(owner)) as UnfollowResult;
    expect(removed).toEqual({ domain, removed: true });
    const again = await gateway.execute('unfollowDomain', { input: { domain } }, context(owner)) as UnfollowResult;
    expect(again).toEqual({ domain, removed: false });
  });
});
