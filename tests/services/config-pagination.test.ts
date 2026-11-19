import { expect, test } from '@jest/globals';
import { loadConnections } from '../../src/connections/config';
import { ReportCursor, validatePage } from '../../src/reports/pagination';

const token = 'credencial-ficticia-para-pruebas-123456789';
test('sin destinos los adaptadores quedan sin configurar', () => {
  expect(loadConnections({}, false)).toEqual({ reports: undefined, investigator: undefined });
});
test('carga destinos explícitos sin exponer credenciales en errores', () => {
  expect(loadConnections({ REPORTS_GRPC_TARGET: 'reports:8080', REPORTS_INTERNAL_TOKEN: token, REPORTS_CA_PATH: '/ca.pem',
    INVESTIGATOR_URL: 'https://investigator.example.test', INVESTIGATOR_INTERNAL_TOKEN: token }, true)).toMatchObject({ reports: { target: 'reports:8080' } });
  expect(loadConnections({ REPORTS_GRPC_TARGET: 'reports:8080', REPORTS_INTERNAL_TOKEN: token, REPORTS_ALLOW_INSECURE: 'true' }, false).reports).toBeDefined();
});
test.each([
  { REPORTS_GRPC_TARGET: 'reports:8080' }, { REPORTS_GRPC_TARGET: 'reports:0', REPORTS_INTERNAL_TOKEN: token },
  { REPORTS_INTERNAL_TOKEN: token }, { INVESTIGATOR_URL: 'http://localhost:8000' },
  { INVESTIGATOR_INTERNAL_TOKEN: token }, { INVESTIGATOR_URL: 'https://user:secret@example.test', INVESTIGATOR_INTERNAL_TOKEN: token },
  { INVESTIGATOR_URL: 'https://example.test/path', INVESTIGATOR_INTERNAL_TOKEN: token },
])('rechaza una conexión incompleta o inválida', (env) => expect(() => loadConnections(env, false)).toThrow());
test('producción rechaza reportes sin TLS e investigador HTTP', () => {
  expect(() => loadConnections({ REPORTS_GRPC_TARGET: 'reports:8080', REPORTS_INTERNAL_TOKEN: token, REPORTS_ALLOW_INSECURE: 'true' }, true)).toThrow();
  expect(() => loadConnections({ INVESTIGATOR_URL: 'http://localhost:8000', INVESTIGATOR_INTERNAL_TOKEN: token }, true)).toThrow();
});
test('valida tamaño y cursor de página', () => {
  expect(validatePage(null)).toEqual({ first: 20 });
  for (const value of [{ first: 0 }, { first: 101 }, { first: 1.5 }, { after: '' }, { after: 'x'.repeat(513) }]) {
    expect(() => validatePage(value)).toThrow();
  }
});
test('el cursor firmado vincula operación, usuario y dominio', () => {
  const cursor = new ReportCursor(token);
  const encoded = cursor.encode(20, 'user-test', 'example.test');
  expect(cursor.decode(encoded, 'user-test', 'example.test')).toBe(20);
  expect(cursor.decode(undefined, 'user-test', 'example.test')).toBe(0);
  const long = cursor.encode(2147483647, 'u'.repeat(128), 'd'.repeat(253));
  expect(long.length).toBeLessThanOrEqual(512);
  expect(cursor.decode(long, 'u'.repeat(128), 'd'.repeat(253))).toBe(2147483647);
  for (const [value, user, domain] of [[encoded+'x', 'user-test', 'example.test'], [encoded, 'other', 'example.test'],
    [encoded, 'user-test', 'other.test'], ['invalid', 'user-test', 'example.test'],
    [cursor.encode(-1, 'user-test', 'example.test'), 'user-test', 'example.test']]) {
    expect(() => cursor.decode(value, user, domain)).toThrow();
  }
});
