import { afterEach, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApplication } from '../../src/application';
import { AmqpRpcClient } from '../../src/tracking/amqp-rpc.client';
import { AmqpTrackingGateway } from '../../src/tracking/amqp-tracking.gateway';
import { TokenService } from '../../src/security/token.service';
import { fakeAccounts, testConfig, user } from '../support/auth-fixtures';
import { fakeCases } from '../support/cases-fixtures';
import { fakeServices } from '../support/services-fixtures';
import { answer, fakeBroker } from '../support/amqp-double';

const config = testConfig();
const token = new TokenService(config).issue(user).accessToken;
const runtimes: Awaited<ReturnType<typeof createApplication>>[] = [];
afterEach(async () => { for (const runtime of runtimes.splice(0)) await runtime.close(); });
const endpoint = { url: 'amqp://bff:clave@rabbitmq:5672', timeoutMs: 5000 };

async function setup() {
  const broker = fakeBroker(answer((message) => message.body.operation === 'MarkNotificationRead'
    ? { id: 'n-1', readAt: '2026-11-26T12:00:00Z' }
    : { nodes: [{ id: 'n-1', type: 'DOMAIN_REPORT_VALIDATED', domain: 'tienda.example.test', caseId: null,
      message: 'Nuevo reporte validado.', createdAt: '2026-11-26T12:00:00Z', readAt: null }],
    pageInfo: { endCursor: null, hasNextPage: false } }));
  const tracking = new AmqpTrackingGateway(endpoint, new AmqpRpcClient(endpoint, broker.connector));
  const runtime = await createApplication(config, fakeAccounts(), fakeCases(), { ...fakeServices(), tracking });
  runtimes.push(runtime);
  const send = (query: string, bearer = token) => request(runtime.app.getHttpServer()).post('/graphql')
    .set('authorization', `Bearer ${bearer}`).set('x-scamradar-identity', '{"role":"ADMIN","subjectId":"otro"}').send({ query });
  return { send, broker };
}

test('GraphQL consulta y marca avisos con la identidad del JWT, no la del cliente', async () => {
  const { send, broker } = await setup();
  const list = await send('{notifications(unreadOnly:true){nodes{id type domain caseId readAt} pageInfo{hasNextPage}}}');
  expect(list.body.errors).toBeUndefined();
  expect(list.body.data.notifications.nodes[0]).toEqual({ id: 'n-1', type: 'DOMAIN_REPORT_VALIDATED',
    domain: 'tienda.example.test', caseId: null, readAt: null });
  const read = await send('mutation {markNotificationRead(id:"n-1"){id readAt}}');
  expect(read.body.data.markNotificationRead).toEqual({ id: 'n-1', readAt: '2026-11-26T12:00:00.000Z' });
  for (const message of broker.channel.published) {
    expect(message.body.identity).toEqual(expect.objectContaining({ subjectId: user.id, role: 'USER' }));
  }
  expect(broker.channel.published[0].body.correlationId).toBe(list.headers['x-correlation-id']);
});

test('sin sesión válida no se publica nada en el broker', async () => {
  const { send, broker } = await setup();
  const response = await send('{followedDomains{nodes{id}}}', 'invalid');
  expect(response.body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
  expect(broker.connector).not.toHaveBeenCalled();
});
