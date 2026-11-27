import { expect, test } from '@jest/globals';
import { parseTrackingReply } from '../../src/tracking/amqp-replies';

const valid = { schemaVersion: 1, requestId: 'request', correlationId: 'trace', data: {}, error: null };
const parse = (value: unknown) => parseTrackingReply(Buffer.from(JSON.stringify(value)), 'request', 'trace');

test.each([
  { ...valid, schemaVersion: 2 }, { ...valid, requestId: 'otro' }, { ...valid, correlationId: 'otra' },
  { ...valid, data: null }, { ...valid, data: [], error: null }, { ...valid, field: 'privado' },
  { ...valid, error: { code: 'NOT_FOUND', retryable: false } },
  { ...valid, data: null, error: { code: 12, retryable: false } },
  { ...valid, data: null, error: { code: 'NOT_FOUND', retryable: 'false' } },
  { ...valid, data: null, error: { code: 'NOT_FOUND', retryable: false, message: 'privado' } },
])('rechaza un sobre inválido o incompatible', (value) => {
  expect(() => parse(value)).toThrow(expect.objectContaining({ extensions: { code: 'SERVICE_UNAVAILABLE', retryable: true } }));
});

test.each(['NOT_FOUND', 'BAD_USER_INPUT', 'CONFLICT', 'FORBIDDEN', 'INTERNAL_ERROR'])('traduce %s sin datos internos', (code) => {
  expect(() => parse({ ...valid, data: null, error: { code, retryable: false } }))
    .toThrow(expect.objectContaining({ extensions: expect.objectContaining({ code }) }));
});

test.each(['UNSUPPORTED_OPERATION', 'UNSUPPORTED_VERSION', 'DESCONOCIDO'])('una incompatibilidad %s es indisponibilidad del proveedor', (code) => {
  expect(() => parse({ ...valid, data: null, error: { code, retryable: false } }))
    .toThrow(expect.objectContaining({ extensions: expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }) }));
});

test('limita el tamaño y rechaza JSON ilegible', () => {
  expect(() => parseTrackingReply(Buffer.alloc(512 * 1024 + 1), 'request', 'trace')).toThrow();
  expect(() => parseTrackingReply(Buffer.from('{'), 'request', 'trace')).toThrow();
});
