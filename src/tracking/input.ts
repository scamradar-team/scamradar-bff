import { domainToASCII } from 'node:url';
import { PublicError } from '../security/errors';

export interface TrackingArgs { input?: unknown; id?: unknown; page?: unknown }

export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) throw new PublicError('BAD_USER_INPUT');
  return value;
}

export function pageInput(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) return { first: 20 };
  if (typeof value !== 'object' || Array.isArray(value)) throw new PublicError('BAD_USER_INPUT');
  const page = value as Record<string, unknown>;
  if (Object.keys(page).some((key) => !['first', 'after'].includes(key))) throw new PublicError('BAD_USER_INPUT');
  const first = page.first ?? 20;
  if (!Number.isInteger(first) || Number(first) < 1 || Number(first) > 100 ||
    (page.after != null && (typeof page.after !== 'string' || !page.after.length || page.after.length > 512)))
    throw new PublicError('BAD_USER_INPUT');
  return { first, ...(page.after == null ? {} : { after: page.after }) };
}

/** Comprueba formato; tracking conserva la normalización de negocio y la unicidad. */
export function domainInput(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PublicError('BAD_USER_INPUT');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== 'domain') || typeof input.domain !== 'string') throw new PublicError('BAD_USER_INPUT');
  const domain = input.domain.trim();
  if (!domain || domain.length > 253 || /[\s/\\:@?#[\]]/.test(domain) || !domainToASCII(domain))
    throw new PublicError('BAD_USER_INPUT');
  return domain;
}
