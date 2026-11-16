import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { GrpcAccountsGateway } from '../../src/accounts/grpc-accounts.gateway';
import { loadConfig } from '../../src/config';
import type { Account } from '../../src/accounts/account';

const endpoint = process.env.BFF_TEST_URL;
const secret = process.env.TEST_JWT_SECRET;
if (!endpoint || !secret) throw new Error('La prueba real requiere BFF_TEST_URL y TEST_JWT_SECRET.');
const password = `ClaveTemporal-${randomUUID()}`;
const email = `verificacion-${randomUUID()}@example.test`;
let account: Account;
let accessToken: string;
let realAccounts: GrpcAccountsGateway;
const gateways: GrpcAccountsGateway[] = [];
const access = (name: string) => `mutation($input:${name === 'login' ? 'Login' : 'Register'}Input!) {
  ${name}(input:$input) { accessToken expiresAt account { id email role } }
}`;
async function query(document: string, variables?: object, token?: string, headers = {}) {
  const response = await fetch(endpoint!, { method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: JSON.stringify({ query: document, variables }), signal: AbortSignal.timeout(5000) });
  return response.json();
}
beforeAll(async () => {
  realAccounts = new GrpcAccountsGateway(loadConfig({ JWT_SECRET: secret,
    ACCOUNTS_PROTO_PATH: `${process.cwd()}/contracts/grpc/analysis.proto`,
    ACCOUNTS_GRPC_TARGET: process.env.ACCOUNTS_TEST_TARGET,
    ACCOUNTS_INTERNAL_TOKEN: process.env.TEST_INTERNAL_TOKEN, ACCOUNTS_ALLOW_INSECURE: 'true' }));
  gateways.push(realAccounts);
  const until = Date.now() + 20000;
  while (true) {
    try {
      let ready = false;
      try {
        await realAccounts.authenticate({ email, password }, { correlationId: randomUUID(), deadline: Date.now() + 1000 });
      } catch (error) {
        ready = (error as { extensions?: { code?: string } }).extensions?.code === 'UNAUTHENTICATED';
      }
      const body = await query('{ me { id } }');
      if (ready && body.errors?.[0]?.extensions.code === 'UNAUTHENTICATED') break;
    } catch { /* Los procesos pueden seguir iniciando durante la comprobación. */ }
    if (Date.now() >= until) throw new Error('El servicio real de cuentas no estuvo disponible a tiempo.');
    await new Promise((resolve) => setTimeout(resolve, 1100));
  }
}, 25000);
afterAll(() => { gateways.forEach((gateway) => gateway.close()); });

test('registra una cuenta USER en PostgreSQL por GraphQL y obtiene JWT', async () => {
  const body = await query(access('register'), { input: { email, password } });
  expect(body.errors).toBeUndefined();
  account = body.data.register.account;
  accessToken = body.data.register.accessToken;
  expect(account).toEqual({ id: expect.any(String), email, role: 'USER' });
  expect(JSON.stringify(body)).not.toContain(password);
  expect(JSON.stringify(body)).not.toContain('hashed');
});
test('autentica la cuenta persistida y recupera solo su identidad', async () => {
  const body = await query(access('login'), { input: { email, password } });
  expect(body.errors).toBeUndefined();
  expect(body.data.login.account).toEqual(account);
  const own = await query('{ me { id email role } }', undefined, accessToken,
    { 'x-scamradar-identity': JSON.stringify({ subjectId: 'ajeno', role: 'ADMIN' }) });
  expect(own.data.me).toEqual(account);
});
test('rechaza contraseña incorrecta y registro duplicado sin detalles internos', async () => {
  await expect(realAccounts.authenticate({ email, password: 'OtraClaveTemporal123!' },
    { correlationId: randomUUID(), deadline: Date.now() + 3000 }))
    .rejects.toHaveProperty('extensions.code', 'UNAUTHENTICATED');
  const duplicate = await query(access('register'), { input: { email, password } });
  expect(duplicate.errors[0].extensions.code).toBe('REGISTRATION_REJECTED');
});
test('rechaza sesión ausente, firma inválida, token vencido y rol insuficiente', async () => {
  const own = '{ me { id } }';
  expect((await query(own)).errors[0].extensions.code).toBe('UNAUTHENTICATED');
  expect((await query(own, undefined, 'token-invalido')).errors[0].extensions.code).toBe('UNAUTHENTICATED');
  const now = Math.floor(Date.now() / 1000);
  const expired = new JwtService().sign({ sub: account.id, role: 'USER', jti: randomUUID(),
    iss: 'scamradar-bff', aud: 'scamradar-web', iat: now - 1000, exp: now - 100 }, { secret, algorithm: 'HS256' });
  expect((await query(own, undefined, expired)).errors[0].extensions.code).toBe('UNAUTHENTICATED');
  expect((await query('{ pendingReports { nodes { id } } }', undefined, accessToken)).errors[0].extensions.code).toBe('FORBIDDEN');
});
test('una segunda cuenta no puede cambiar el propietario de me', async () => {
  const body = await query(access('register'), { input: { email: `segunda-${randomUUID()}@example.test`, password } });
  expect(body.errors).toBeUndefined();
  const second = body.data.register;
  expect(second.account.id).not.toBe(account.id);
  const own = await query('{ me { id } }', undefined, second.accessToken,
    { 'x-scamradar-actor': account.id });
  expect(own.data.me.id).toBe(second.account.id);
  const cross = await query('{ me(userId:"ajeno") { id } }', undefined, second.accessToken);
  expect(cross.errors[0].extensions.code).toBe('GRAPHQL_VALIDATION_FAILED');
});
test('el servicio real rechaza una credencial interna incorrecta', async () => {
  const gateway = new GrpcAccountsGateway(loadConfig({ JWT_SECRET: secret,
    ACCOUNTS_PROTO_PATH: `${process.cwd()}/contracts/grpc/analysis.proto`,
    ACCOUNTS_GRPC_TARGET: process.env.ACCOUNTS_TEST_TARGET,
    ACCOUNTS_INTERNAL_TOKEN: 'credencial-incorrecta-solo-de-prueba-123456', ACCOUNTS_ALLOW_INSECURE: 'true' }));
  gateways.push(gateway);
  await expect(gateway.authenticate({ email, password }, { correlationId: randomUUID(), deadline: Date.now() + 3000 }))
    .rejects.toHaveProperty('extensions.code', 'UNAUTHENTICATED');
});
