import { afterEach, beforeEach, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApplication } from '../../src/application';
import { TokenService } from '../../src/security/token.service';
import { PublicError } from '../../src/security/errors';
import { credentials, fakeAccounts, testConfig, user, admin } from '../support/auth-fixtures';

let runtime: Awaited<ReturnType<typeof createApplication>>;
let accounts: ReturnType<typeof fakeAccounts>;
const config = testConfig();
const login = 'mutation Login($input: LoginInput!) { login(input:$input) { accessToken expiresAt account { id email role } } }';
const registration = login.replace(/Login/g, 'Register').replace(/login/g, 'register');
beforeEach(async () => { accounts = fakeAccounts(); runtime = await createApplication(config, accounts); });
afterEach(async () => { await runtime?.close(); });
function send(query: string, token?: string, variables?: object) {
  const call = request(runtime.app.getHttpServer()).post('/graphql').send({ query, variables });
  return token ? call.set('authorization', `Bearer ${token}`) : call;
}

test('registro emite JWT y me devuelve exclusivamente la cuenta autenticada', async () => {
  const result = await send(registration, undefined, { input: credentials });
  expect(result.status).toBe(200);
  expect(result.body.errors).toBeUndefined();
  const session = result.body.data.register;
  expect(session.account).toEqual(user);
  const me = await send('{ me { id email role } }', session.accessToken);
  expect(me.body.data.me).toEqual(user);
  expect(result.headers['cache-control']).toBe('no-store');
  expect(result.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
});
test('inicio emite sesión sin datos sensibles de cuentas', async () => {
  accounts.authenticate.mockResolvedValue({ ...user, hashedPassword: 'secreto' } as typeof user);
  const result = await send(login, undefined, { input: credentials });
  expect(result.body.data.login.account).toEqual(user);
  expect(JSON.stringify(result.body)).not.toContain('secreto');
});
test.each([undefined, 'token-falso'])('sin JWT válido no ejecuta operaciones privadas', async (token) => {
  const result = await send('{ me { id } }', token);
  expect(result.body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
  expect(accounts.getAccount).not.toHaveBeenCalled();
});
test('ignora identidad del navegador y aísla me entre dos usuarios', async () => {
  accounts.getAccount.mockImplementation(async (identity) => ({ ...user, id: identity.subjectId }));
  const tokens = new TokenService(config);
  const first = await send('{ me { id } }', tokens.issue(user).accessToken).set('x-scamradar-identity', JSON.stringify(admin));
  const second = await send('{ me { id } }', tokens.issue({ ...user, id: 'user-2' }).accessToken);
  expect(first.body.data.me.id).toBe(user.id);
  expect(second.body.data.me.id).toBe('user-2');
  expect(accounts.getAccount.mock.calls[0][0].role).toBe('USER');
});
test('rechaza propietario o rol arbitrarios en las operaciones de entrada', async () => {
  const query = '{ me(userId:"ajeno") { id } }';
  expect((await send(query)).body.errors[0].extensions.code).toBe('GRAPHQL_VALIDATION_FAILED');
  const result = await send(registration, undefined, { input: { ...credentials, role: 'ADMIN' } });
  expect(result.body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(accounts.register).not.toHaveBeenCalled();
});
test('USER no puede revisar reportes, tampoco ocultando el campo con alias', async () => {
  const query = 'mutation { otra: reviewReport(input:{reportId:"r",decision:VALIDATED,reason:"motivo",expectedVersion:1}) { id } }';
  const result = await send(query, new TokenService(config).issue(user).accessToken);
  expect(result.body.errors[0].extensions.code).toBe('FORBIDDEN');
  expect(accounts.getAccount).not.toHaveBeenCalled();
});
test('ADMIN requiere rol vigente y las funciones ajenas a acceso permanecen no disponibles', async () => {
  const token = new TokenService(config).issue(admin).accessToken;
  accounts.getAccount.mockResolvedValue({ ...admin, role: 'USER' });
  expect((await send('{ pendingReports { nodes { id } } }', token)).body.errors[0].extensions.code).toBe('FORBIDDEN');
  accounts.getAccount.mockResolvedValue(admin);
  expect((await send('{ pendingReports { nodes { id } } }', token)).body.errors[0].extensions.code).toBe('SERVICE_UNAVAILABLE');
});
test('no reenvía errores internos ni hashes en una respuesta fallida', async () => {
  accounts.authenticate.mockRejectedValue(new Error('HASH_PRIVADO_DATABASE_HOST'));
  const result = await send(login, undefined, { input: credentials });
  expect(result.body.errors[0].extensions).toEqual({
    code: 'INTERNAL_ERROR', correlationId: result.headers['x-correlation-id'], retryable: false,
  });
  expect(JSON.stringify(result.body)).not.toMatch(/HASH_PRIVADO|stacktrace/);
});
test('credenciales incorrectas no distinguen cuentas existentes', async () => {
  accounts.authenticate.mockRejectedValue(new PublicError('UNAUTHENTICATED'));
  expect((await send(login, undefined, { input: credentials })).body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
});
test('entradas inválidas no llegan a cuentas y no exponen contraseñas', async () => {
  const result = await send(registration, undefined, { input: { ...credentials, password: 'corta' } });
  expect(result.body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(accounts.register).not.toHaveBeenCalled();
});
