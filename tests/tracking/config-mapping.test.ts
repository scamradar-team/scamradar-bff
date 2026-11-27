import { expect, test } from '@jest/globals';
import { loadTrackingConfig } from '../../src/tracking/config';
import { domainInput, identifier, pageInput } from '../../src/tracking/input';
import { connection, followedDomain, markedRead, notification, object, unfollowedDomain } from '../../src/tracking/mapping';

const url = 'amqp://usuario:clave-ficticia@broker:5672/%2F';
const followed = { id: 'f1', domain: 'example.test', createdAt: '2026-11-27T00:00:00.000Z' };
const notice = { ...followed, message: 'El análisis está listo.', readAt: null };

test('configuración opcional, plazo y transporte privado sin filtrar credenciales', () => {
  expect(loadTrackingConfig({}, false)).toBeUndefined();
  expect(loadTrackingConfig({ TRACKING_AMQP_URL: url }, false)).toEqual({ url, timeoutMs: 3000 });
  expect(loadTrackingConfig({ TRACKING_AMQP_URL: url.replace('amqp:', 'amqps:'), TRACKING_RPC_TIMEOUT_MS: '500' }, true)?.timeoutMs).toBe(500);
});
test.each([url, 'amqps://broker', 'https://usuario:clave-ficticia@broker', 'amqps://usuario:clave-ficticia@broker:0',
  'amqps://usuario:clave-ficticia@broker/path/extra', 'amqps://usuario:clave-ficticia@broker/%ZZ',
  'amqps://usuario:clave-ficticia@broker/#hash'])('rechaza configuración productiva incompatible: %s', (value) => {
  expect(() => loadTrackingConfig({ TRACKING_AMQP_URL: value }, true)).toThrow('conexión de seguimiento');
  try { loadTrackingConfig({ TRACKING_AMQP_URL: value }, true); }
  catch (error) { expect(String(error)).not.toContain('clave-ficticia'); }
});
test.each(['0', '49', '5001', '1.5', 'abc'])('plazo fuera de límites: %s', (value) => {
  expect(() => loadTrackingConfig({ TRACKING_AMQP_URL: url, TRACKING_RPC_TIMEOUT_MS: value }, false)).toThrow();
});
test('valida paginación y conserva solamente entradas permitidas', () => {
  expect(pageInput(undefined)).toEqual({ first: 20 });
  expect(pageInput(null)).toEqual({ first: 20 });
  expect(pageInput({ first: null, after: null })).toEqual({ first: 20 });
  expect(pageInput({ first: 2, after: 'cursor' })).toEqual({ first: 2, after: 'cursor' });
  for (const input of [[], 'x', { first: 0 }, { first: 101 }, { first: 1.5 }, { after: '' }, { after: 'x'.repeat(513) }, { userId: 'otro' }])
    expect(() => pageInput(input)).toThrow();
  expect(identifier('notificacion')).toBe('notificacion');
  for (const input of ['', ' ', 7, 'x'.repeat(129)]) expect(() => identifier(input)).toThrow();
});
test('comprueba formato de dominio sin interpretar una URL ni agregar propietario', () => {
  expect(domainInput({ domain: ' EXAMPLE.test. ' })).toBe('EXAMPLE.test.');
  for (const input of [null, [], {}, { domain: 'https://example.test' }, { domain: 'user@example.test' },
    { domain: 'x'.repeat(254) }, { domain: '' }, { domain: 'example.test', userId: 'otro' }])
    expect(() => domainInput(input)).toThrow();
});
test('proyecta campos mínimos y conserva dominio ausente sin inventarlo', () => {
  expect(followedDomain({ ...followed, subjectId: 'privado' })).toEqual(followed);
  expect(notification({ ...notice, domain: null, subjectId: 'privado', caseId: 'privado' })).toEqual({ ...notice, domain: null });
  expect(unfollowedDomain({ domain: 'example.test', removed: false })).toEqual({ domain: 'example.test', removed: false });
  expect(markedRead({ id: 'n1', readAt: followed.createdAt }, 'n1')).toBe(followed.createdAt);
  expect(connection({ nodes: [followed], pageInfo: { endCursor: 'fin', hasNextPage: false } }, 1, followedDomain).nodes).toEqual([followed]);
});
test('rechaza respuestas malformadas del proveedor', () => {
  for (const input of [null, [], 'x']) expect(() => object(input)).toThrow();
  for (const input of [{ ...followed, id: '' }, { ...followed, domain: 'https://example.test' }, { ...followed, createdAt: 'no-fecha' }])
    expect(() => followedDomain(input)).toThrow();
  expect(() => notification({ ...notice, message: '' })).toThrow();
  expect(() => notification({ ...notice, readAt: 'inválido' })).toThrow();
  expect(() => markedRead({ id: 'ajeno', readAt: followed.createdAt }, 'n1')).toThrow();
  expect(() => unfollowedDomain({ domain: 'example.test', removed: 'no' })).toThrow();
  for (const input of [{ nodes: [followed, followed], pageInfo: { endCursor: null, hasNextPage: false } },
    { nodes: [], pageInfo: { endCursor: null, hasNextPage: true } }, { nodes: [], pageInfo: { endCursor: 1, hasNextPage: false } }])
    expect(() => connection(input, 1, followedDomain)).toThrow();
});
