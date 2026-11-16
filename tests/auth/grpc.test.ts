import { afterEach, expect, test } from '@jest/globals';
import { status } from '@grpc/grpc-js';
import { GrpcAccountsGateway } from '../../src/accounts/grpc-accounts.gateway';
import { mapGrpcError } from '../../src/accounts/grpc-errors';
import { credentials, requestContext, testConfig, user } from '../support/auth-fixtures';
import { fixturePath, startAccountsDouble } from '../support/grpc-double';

const closers: (() => void)[] = [];
afterEach(() => { closers.splice(0).reverse().forEach((close) => close()); });

async function connect(handlers = {}) {
  const server = await startAccountsDouble(handlers);
  closers.push(server.close);
  const gateway = new GrpcAccountsGateway(testConfig({ accountsProtoPath: fixturePath,
    accountsService: 'scamradar.analysis.v1.AccountService', accountsTarget: server.target,
    accountsAllowInsecure: true, accountsToken: 'credencial-ficticia-del-servicio-12345' }));
  closers.push(() => gateway.close());
  return { gateway, server };
}

test('registro e inicio cruzan gRPC y la respuesta pública no contiene hash', async () => {
  const { gateway, server } = await connect();
  await expect(gateway.register(credentials, requestContext())).resolves.toEqual(user);
  await expect(gateway.authenticate(credentials, requestContext())).resolves.toEqual(user);
  expect(server.calls[0].request).toMatchObject(credentials);
  expect(server.calls[0].metadata.get('x-internal-token')).toEqual(['credencial-ficticia-del-servicio-12345']);
  expect(server.calls[0].metadata.get('authorization')).toEqual([]);
});
test('propaga sujeto verificado y correlación por un canal autenticado', async () => {
  const { gateway, server } = await connect();
  const context = requestContext();
  const identity = { subjectId: user.id, role: 'USER' as const, correlationId: context.correlationId, authVersion: 1 as const };
  await gateway.getAccount(identity, context);
  expect(server.calls[0].request).toEqual({ accountId: user.id });
  expect(JSON.parse(String(server.calls[0].metadata.get('x-scamradar-identity')[0]))).toEqual(identity);
  expect(server.calls[0].metadata.get('x-correlation-id')).toEqual([context.correlationId]);
});
test('respeta deadline sin enviar una solicitud vencida', async () => {
  const { gateway, server } = await connect();
  await expect(gateway.authenticate(credentials, requestContext({ deadline: 0 })))
    .rejects.toHaveProperty('extensions.code', 'TIMEOUT');
  expect(server.calls).toHaveLength(0);
});
test('un servidor lento produce TIMEOUT con deadline real', async () => {
  const { gateway } = await connect({ Authenticate: () => {} });
  await expect(gateway.authenticate(credentials, requestContext({ deadline: Date.now() + 50 })))
    .rejects.toHaveProperty('extensions.code', 'TIMEOUT');
});
test('sanea errores gRPC y respuestas incompatibles', async () => {
  const { gateway } = await connect({ Authenticate: (_call: unknown, callback: any) =>
    callback({ code: status.UNAUTHENTICATED, details: 'hash-privado' }) });
  await expect(gateway.authenticate(credentials, requestContext())).rejects.toMatchObject({
    message: 'Las credenciales o la sesión no son válidas.', extensions: { code: 'UNAUTHENTICATED' },
  });
  const other = await connect({ GetAccount: (_call: unknown, callback: any) => callback(null, {}) });
  await expect(other.gateway.getAccount({ subjectId: user.id, role: 'USER', correlationId: 'test', authVersion: 1 }, requestContext()))
    .rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
});
test('un contrato que no contiene el servicio requerido impide iniciar', () => {
  expect(() => new GrpcAccountsGateway(testConfig({ accountsProtoPath: fixturePath, accountsService: 'missing.Service' })))
    .toThrow('contrato');
});
test.each([
  [status.DEADLINE_EXCEEDED, 'Authenticate', 'TIMEOUT'],
  [status.UNAVAILABLE, 'GetAccount', 'SERVICE_UNAVAILABLE'],
  [status.ALREADY_EXISTS, 'Register', 'REGISTRATION_REJECTED'],
  [status.NOT_FOUND, 'Authenticate', 'UNAUTHENTICATED'],
  [status.NOT_FOUND, 'GetAccount', 'NOT_FOUND'],
  [status.PERMISSION_DENIED, 'GetAccount', 'INTERNAL_ERROR'],
])('mapea errores técnicos sin filtrar detalles', (code, method, expected) => {
  expect(mapGrpcError(Number(code), String(method)).extensions.code).toBe(expected);
});
