import { afterEach, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApplication } from '../../src/application';
import { GrpcCasesGateway } from '../../src/cases/grpc-cases.gateway';
import { UnavailableCasesGateway } from '../../src/cases/cases.gateway';
import { validateCasePage, mapCaseConnection } from '../../src/cases/history';
import { TokenService } from '../../src/security/token.service';
import { fakeAccounts, requestContext, testConfig, user } from '../support/auth-fixtures';
import { caseFixture, fakeCases } from '../support/cases-fixtures';
import { startCasesDouble } from '../support/cases-grpc-double';

const closers: Array<() => unknown> = [];
afterEach(async () => { for (const close of closers.splice(0).reverse()) await close(); });

test('paginación predeterminada y cursor opaco sin propietario cliente', () => {
  expect(validateCasePage(null)).toEqual({ first: 20 });
  expect(validateCasePage({ first: 1, after: 'opaco' })).toEqual({ first: 1, after: 'opaco' });
  expect(validateCasePage({ first: 100, after: null })).toEqual({ first: 100 });
});
test.each([[], 3, { ownerId: 'otro' }, { first: 0 }, { first: 101 }, { first: 1.5 },
  { after: '' }, { after: 7 }, { after: 'x'.repeat(513) }])('rechaza página inválida %j', (page) => {
  expect(() => validateCasePage(page)).toThrow();
});
test('proyecta listas privadas y representa lista vacía sin cursor', () => {
  expect(mapCaseConnection({ nodes: [{ ...caseFixture, accountId: 'privado' }],
    pageInfo: { endCursor: 'opaco', hasNextPage: false } }, 20).nodes).toEqual([caseFixture]);
  expect(mapCaseConnection({ nodes: [], pageInfo: { endCursor: '', hasNextPage: false } }, 20))
    .toEqual({ nodes: [], pageInfo: { endCursor: null, hasNextPage: false } });
});
test.each([null, {}, { nodes: [] }, { nodes: [caseFixture, caseFixture], pageInfo: {} },
  { nodes: [], pageInfo: { endCursor: '', hasNextPage: true } },
  { nodes: [], pageInfo: { endCursor: 'incoherente', hasNextPage: false } },
  { nodes: [], pageInfo: { endCursor: 3, hasNextPage: false } },
  { nodes: [], pageInfo: { endCursor: 'x'.repeat(513), hasNextPage: false } }])
('rechaza respuesta incompatible %j', (value) => expect(() => mapCaseConnection(value, 1)).toThrow());

test('ListCases usa contrato y metadata autenticada, sin identidad en payload', async () => {
  const server = await startCasesDouble();
  closers.push(server.close);
  const gateway = new GrpcCasesGateway(testConfig({ accountsTarget: server.target, accountsToken: 'solo-pruebas' }));
  closers.push(() => gateway.close());
  const context = requestContext({ identity: { subjectId: user.id, role: 'USER', correlationId: 'traza', authVersion: 1 } });
  const result = await gateway.list({ first: 20, after: 'cursor-anterior' }, context);
  expect(result.nodes).toEqual([caseFixture]);
  expect(server.calls[0].request).toEqual({ page: { first: 20, after: 'cursor-anterior' } });
  expect(JSON.parse(String(server.calls[0].metadata.get('x-scamradar-identity')[0]))).toEqual(context.identity);
});

test('GraphQL lista con JWT verificado y rechaza acceso/entradas inválidas antes del gateway', async () => {
  const gateway = fakeCases();
  const config = testConfig();
  const runtime = await createApplication(config, fakeAccounts(), gateway);
  closers.push(runtime.close);
  const query = 'query($page:PageInput){cases(page:$page){nodes{id} pageInfo{endCursor hasNextPage}}}';
  const send = (page: unknown, token: string) => request(runtime.app.getHttpServer()).post('/graphql')
    .set('authorization', `Bearer ${token}`).set('x-scamradar-identity', '{"subjectId":"ajeno"}')
    .send({ query, variables: { page } });
  const token = new TokenService(config).issue(user).accessToken;
  const result = await send({ first: 1 }, token);
  expect(result.body.errors).toBeUndefined();
  expect(result.body.data.cases.nodes).toEqual([{ id: caseFixture.id }]);
  expect(gateway.list).toHaveBeenCalledWith({ first: 1 }, expect.objectContaining({
    identity: expect.objectContaining({ subjectId: user.id }),
  }));
  gateway.list.mockClear();
  expect((await send({ first: 0 }, token)).body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect((await send({ first: 1, ownerId: 'ajeno' }, token)).body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect((await send({}, 'inválido')).body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
  expect(gateway.list).not.toHaveBeenCalled();
});
test('sin destino configurado el historial no simula listas vacías', async () => {
  await expect(new UnavailableCasesGateway().list()).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
});
