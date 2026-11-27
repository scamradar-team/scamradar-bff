import { validatePage } from '../reports/pagination';
import { PublicError } from '../security/errors';
import { isRecord } from './rpc-envelope';

/**
 * Extrae el dominio de FollowDomainInput. La normalización (minúsculas, IDNA, sin punto final)
 * la aplica tracking con sus vectores compartidos; aquí solo se limita tipo y tamaño.
 * @throws PublicError BAD_USER_INPUT
 */
export function domainInput(input: unknown): string {
  const domain = isRecord(input) ? input.domain : undefined;
  if (typeof domain !== 'string' || !domain.trim() || domain.length > 253 || Object.keys(input as object).length !== 1) {
    throw new PublicError('BAD_USER_INPUT');
  }
  return domain.trim();
}

/** Identificador de notificación de 1 a 128 caracteres. @throws PublicError BAD_USER_INPUT */
export function notificationId(id: unknown): string {
  if (typeof id !== 'string' || !id.trim() || id.length > 128) throw new PublicError('BAD_USER_INPUT');
  return id;
}

/** Payload de listados: `page` (1-100, cursor opaco ≤ 512) y `unreadOnly` opcional. */
export function listPayload(page: unknown, unreadOnly?: unknown): Record<string, unknown> {
  const { first, after } = validatePage(page);
  const payload: Record<string, unknown> = { page: after === undefined ? { first } : { first, after } };
  if (unreadOnly !== undefined && unreadOnly !== null) {
    if (typeof unreadOnly !== 'boolean') throw new PublicError('BAD_USER_INPUT');
    payload.unreadOnly = unreadOnly;
  }
  return payload;
}
