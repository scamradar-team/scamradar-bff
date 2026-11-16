import { afterEach, beforeEach, expect, test } from '@jest/globals';
import request from 'supertest';
import { parse, validate, buildSchema } from 'graphql';
import { createApplication } from '../../src/application';
import { inputLimits } from '../../src/graphql/input-limits';
import { credentials, fakeAccounts, testConfig } from '../support/auth-fixtures';

let runtime: Awaited<ReturnType<typeof createApplication>>;
let accounts: ReturnType<typeof fakeAccounts>;
beforeEach(async () => { accounts = fakeAccounts(); runtime = await createApplication(testConfig(), accounts); });
afterEach(async () => { await runtime?.close(); });
const query = 'mutation Login($input: LoginInput!) { login(input:$input) { accessToken } }';

test('limita intentos por IP aunque cambie el correo', async () => {
  for (let index = 0; index < 5; index++) {
    await request(runtime.app.getHttpServer()).post('/graphql').send({ query,
      variables: { input: { ...credentials, email: `usuario-${index}@example.test` } } });
  }
  const result = await request(runtime.app.getHttpServer()).post('/graphql').send({ query, variables: { input: credentials } });
  expect(result.body.errors[0].extensions).toMatchObject({ code: 'RATE_LIMITED', retryable: true });
  expect(result.body.errors[0].extensions.retryAfterSeconds).toBeGreaterThan(0);
  expect(accounts.authenticate).toHaveBeenCalledTimes(5);
});
test('los alias cuentan como intentos, no solo como una solicitud HTTP', async () => {
  const fields = Array.from({ length: 6 }, (_, index) =>
    `a${index}: login(input:{email:"usuario@example.test",password:"clave"}) { accessToken }`).join(' ');
  const result = await request(runtime.app.getHttpServer()).post('/graphql').send({ query: `mutation { ${fields} }` });
  expect(result.body.errors[0].extensions.code).toBe('RATE_LIMITED');
  expect(accounts.authenticate).toHaveBeenCalledTimes(5);
});
test('rechaza lotes y documentos con varias operaciones', async () => {
  const batched = await request(runtime.app.getHttpServer()).post('/graphql').send([{ query: '{ me { id } }' }]);
  expect(batched.status).toBe(400);
  const multiple = await request(runtime.app.getHttpServer()).post('/graphql')
    .send({ query: 'query A { me { id } } query B { me { email } }', operationName: 'A' });
  expect(multiple.status).toBe(400);
  expect(accounts.getAccount).not.toHaveBeenCalled();
});
test('rechaza JSON malformado y cuerpo mayor a 64 KiB sin filtrar contenido', async () => {
  const invalid = await request(runtime.app.getHttpServer()).post('/graphql').set('content-type', 'application/json')
    .send('{"password":"SECRETO_DE_PRUEBA",');
  expect(invalid.status).toBe(400);
  expect(JSON.stringify(invalid.body)).not.toContain('SECRETO_DE_PRUEBA');
  const oversized = await request(runtime.app.getHttpServer()).post('/graphql').send({ query: 'x'.repeat(65537) });
  expect(oversized.status).toBe(413);
  expect(oversized.body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
});
test('solo acepta POST y aplica CORS a orígenes explícitos', async () => {
  expect((await request(runtime.app.getHttpServer()).get('/graphql')).status).toBe(405);
  const allowed = await request(runtime.app.getHttpServer()).options('/graphql')
    .set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'POST');
  expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  const denied = await request(runtime.app.getHttpServer()).options('/graphql')
    .set('Origin', 'https://ajeno.example.test').set('Access-Control-Request-Method', 'POST');
  expect(denied.headers['access-control-allow-origin']).toBeUndefined();
});
test('las cuotas HTTP se aplican también a solicitudes GraphQL inválidas', async () => {
  for (let index = 0; index < 120; index++) {
    await request(runtime.app.getHttpServer()).post('/graphql').send({ query: '?' });
  }
  const result = await request(runtime.app.getHttpServer()).post('/graphql').send({ query: '?' });
  expect(result.status).toBe(429);
  expect(result.body.errors[0].extensions.code).toBe('RATE_LIMITED');
});
test('el límite cuenta campos expandidos y profundidad, incluidos fragments', () => {
  const schema = buildSchema('type Query { node: Node } type Node { child: Node value: String }');
  const invalid = [
    '{ node { ' + 'child { '.repeat(8) + 'value' + ' }'.repeat(8) + ' } }',
    '{ node { ' + Array.from({ length: 201 }, (_, index) => `f${index}:value`).join(' ') + ' } }',
    '{ node { ...A } } fragment A on Node { ...B } fragment B on Node { ...A }',
    '{ node { ... on Node { ' + 'child { '.repeat(8) + 'value' + ' }'.repeat(8) + ' } } }',
  ];
  for (const source of invalid) expect(validate(schema, parse(source), [inputLimits])).not.toHaveLength(0);
  expect(validate(schema, parse('{ node { ...A ...Missing } } fragment A on Node { value }'), [inputLimits])).toEqual([]);
});
