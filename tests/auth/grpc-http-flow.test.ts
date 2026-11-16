import { afterEach, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApplication } from '../../src/application';
import { testConfig, credentials, user } from '../support/auth-fixtures';
import { fixturePath, startAccountsDouble } from '../support/grpc-double';

const closers: (() => void | Promise<void>)[] = [];
afterEach(async () => { for (const close of closers.splice(0).reverse()) await close(); });

test('GraphQL → JWT → me cruza un servidor gRPC real con cuentas de prueba', async () => {
  const accounts = await startAccountsDouble();
  closers.push(accounts.close);
  const runtime = await createApplication(testConfig({ accountsProtoPath: fixturePath,
    accountsService: 'scamradar.analysis.v1.AccountService', accountsTarget: accounts.target,
    accountsToken: 'credencial-de-prueba-para-el-bff-12345678', accountsAllowInsecure: true }));
  closers.push(() => runtime.close());
  const login = await request(runtime.app.getHttpServer()).post('/graphql').send({
    query: 'mutation($input:LoginInput!){ login(input:$input){ accessToken account { id email role } } }',
    variables: { input: credentials },
  });
  expect(login.body.errors).toBeUndefined();
  const token = login.body.data.login.accessToken;
  const own = await request(runtime.app.getHttpServer()).post('/graphql')
    .set('authorization', `Bearer ${token}`).set('x-scamradar-actor', 'usuario-ajeno')
    .send({ query: '{ me { id email role } }' });
  expect(own.body.data.me).toEqual(user);
  expect(accounts.calls[1].request).toEqual({ accountId: user.id });
  expect(JSON.parse(String(accounts.calls[1].metadata.get('x-scamradar-identity')[0])))
    .toMatchObject({ subjectId: user.id, role: 'USER' });
  expect(JSON.stringify(own.body)).not.toContain('hash-ficticio');
});
test('sin contrato configurado el servidor arranca y falla de forma explícita al acceder', async () => {
  const runtime = await createApplication(testConfig());
  closers.push(() => runtime.close());
  const result = await request(runtime.app.getHttpServer()).post('/graphql').send({
    query: 'mutation($input:LoginInput!){ login(input:$input){ accessToken } }', variables: { input: credentials },
  });
  expect(result.body.errors[0].extensions.code).toBe('SERVICE_UNAVAILABLE');
});
