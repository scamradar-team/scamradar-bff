import { PublicError, type PublicCode } from '../security/errors';

/** Respuesta de tracking (contracts/v1/common/rpc-response.schema.json). */
export interface ReplyEnvelope {
  data: Record<string, unknown> | null;
  error: { code: string; retryable: boolean } | null;
}

// UNSUPPORTED_OPERATION/VERSION indican incompatibilidad interna: se publican como INTERNAL_ERROR.
const CODES: Record<string, PublicCode> = {
  BAD_USER_INPUT: 'BAD_USER_INPUT', NOT_FOUND: 'NOT_FOUND', FORBIDDEN: 'FORBIDDEN', CONFLICT: 'CONFLICT',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE', INTERNAL_ERROR: 'INTERNAL_ERROR',
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Valida el sobre de respuesta y su correlación.
 * @throws Error si el JSON, la versión, los identificadores o la exclusión data/error no coinciden.
 */
export function parseReply(content: Buffer, requestId: string, correlationId: string): ReplyEnvelope {
  const value: unknown = JSON.parse(content.toString('utf8'));
  if (!isRecord(value) || value.schemaVersion !== 1 || value.requestId !== requestId || value.correlationId !== correlationId) {
    throw new Error('Sobre de respuesta incompatible.');
  }
  const hasData = isRecord(value.data);
  const hasError = isRecord(value.error);
  if (hasData === hasError || (!hasData && value.data !== null) || (!hasError && value.error !== null)) {
    throw new Error('La respuesta debe incluir exactamente data o error.');
  }
  if (hasError) {
    const error = value.error as Record<string, unknown>;
    if (typeof error.code !== 'string' || typeof error.retryable !== 'boolean') throw new Error('Error sin formato.');
    return { data: null, error: { code: error.code, retryable: error.retryable } };
  }
  return { data: value.data as Record<string, unknown>, error: null };
}

/** Traduce un error de negocio de tracking al código público de GraphQL, sin detalles internos. */
export function replyError(error: { code: string }): PublicError {
  return new PublicError(CODES[error.code] ?? 'INTERNAL_ERROR');
}
