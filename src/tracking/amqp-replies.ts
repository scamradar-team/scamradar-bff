import { PublicError, type PublicCode } from '../security/errors';
import type { TrackingReply } from './protocol';

const codes: Record<string, PublicCode> = {
  BAD_USER_INPUT: 'BAD_USER_INPUT', NOT_FOUND: 'NOT_FOUND', FORBIDDEN: 'FORBIDDEN',
  CONFLICT: 'CONFLICT', SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR', UNSUPPORTED_OPERATION: 'SERVICE_UNAVAILABLE',
  UNSUPPORTED_VERSION: 'SERVICE_UNAVAILABLE',
};

export function parseTrackingReply(
  raw: Buffer, requestId: string, identityCorrelationId: string,
): Record<string, unknown> {
  if (raw.byteLength > 512 * 1024) throw unavailable();
  let value: unknown;
  try { value = JSON.parse(raw.toString('utf8')); } catch { throw unavailable(); }
  if (!isReply(value) || value.schemaVersion !== 1 || value.requestId !== requestId ||
      value.correlationId !== identityCorrelationId ||
      (value.data === null) === (value.error === null)) throw unavailable();
  if (value.error) {
    if (!exactKeys(value.error, ['code', 'retryable']) || typeof value.error.code !== 'string' ||
        typeof value.error.retryable !== 'boolean') throw unavailable();
    throw new PublicError(codes[value.error.code] ?? 'SERVICE_UNAVAILABLE');
  }
  if (!isRecord(value.data)) throw unavailable();
  return value.data;
}

function isReply(value: unknown): value is TrackingReply {
  return isRecord(value) && exactKeys(value, ['schemaVersion', 'requestId', 'correlationId', 'data', 'error']) &&
    typeof value.schemaVersion === 'number' && Number.isInteger(value.schemaVersion) && typeof value.requestId === 'string' &&
    typeof value.correlationId === 'string' && (value.data === null || isRecord(value.data)) &&
    (value.error === null || isRecord(value.error));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function unavailable(): PublicError { return new PublicError('SERVICE_UNAVAILABLE'); }
