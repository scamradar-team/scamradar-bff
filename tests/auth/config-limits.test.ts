import { expect, test } from '@jest/globals';
import { loadConfig } from '../../src/config';
import { RequestLimiter } from '../../src/security/request-limiter';
import { formatPublicError } from '../../src/security/errors';
import { testConfig } from '../support/auth-fixtures';

const env = { JWT_SECRET: 'secreto-ficticio-exclusivo-de-pruebas-123456' };
test.each([{}, { ...env, JWT_SECRET: 'corto' }, { ...env, JWT_TTL_SECONDS: '901' },
  { ...env, JWT_TTL_SECONDS: '1.5' }, { ...env, PORT: '0' }, { ...env, CORS_ORIGINS: '*' },
  { ...env, CORS_ORIGINS: 'https://web.example.test/ruta' },
  { ...env, NODE_ENV: 'production' }, { ...env, ACCOUNTS_PROTO_PATH: '/missing.proto' },
  { ...env, NODE_ENV: 'production', CORS_ORIGINS: 'https://web.example.test', ACCOUNTS_ALLOW_INSECURE: 'true' }])
  ('la configuración inválida impide iniciar', (values) => expect(() => loadConfig(values)).toThrow());
test('acepta configuración TLS completa y límites explícitos', () => {
  const config = loadConfig({ ...env, NODE_ENV: 'production', CORS_ORIGINS: 'https://web.example.test',
    ACCOUNTS_PROTO_PATH: '/accounts.proto', ACCOUNTS_GRPC_TARGET: 'accounts:50051',
    ACCOUNTS_INTERNAL_TOKEN: 'credencial-interna-de-prueba-123456789', ACCOUNTS_CA_PATH: '/ca.pem', PORT: '3100' });
  expect(config.production).toBe(true);
  expect(config.port).toBe(3100);
});
test('las cuotas son independientes y se restablecen al vencer', () => {
  const limiter = new RequestLimiter();
  limiter.consume('a', 1, 0);
  expect(() => limiter.consume('a', 1, 1)).toThrow('límite');
  expect(() => limiter.consume('b', 1, 1)).not.toThrow();
  expect(() => limiter.consume('a', 1, 60000)).not.toThrow();
});
test('el almacenamiento de cuotas queda acotado y falla sin permitir exceso', () => {
  const limiter = new RequestLimiter();
  for (let index = 0; index < 10000; index++) limiter.consume(String(index), 1, 0);
  expect(() => limiter.consume('extra', 1, 1)).toThrow('límite');
  expect(() => limiter.consume('extra', 1, 60000)).not.toThrow();
});
test('se descartan mensaje y extensiones internas', () => {
  expect(formatPublicError({ message: 'hash o stack privado', extensions: { code: 'UNKNOWN', stacktrace: ['privado'] } }))
    .toEqual({ message: 'No se pudo completar la solicitud.',
      extensions: { code: 'INTERNAL_ERROR', correlationId: undefined, retryable: false } });
  expect(testConfig().jwtTtlSeconds).toBe(900);
});
