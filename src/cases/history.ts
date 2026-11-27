import { PublicError } from '../security/errors';
import { mapCase } from './mapping';
import type { CaseConnection, CasePage } from './types';

export function validateCasePage(value: unknown): CasePage {
  if (value === undefined || value === null) return { first: 20 };
  if (typeof value !== 'object' || Array.isArray(value)) throw new PublicError('BAD_USER_INPUT');
  const page = value as Partial<CasePage>;
  const first = page.first ?? 20;
  if (Object.keys(page).some((key) => !['first', 'after'].includes(key)) ||
      !Number.isInteger(first) || first < 1 || first > 100 ||
      (page.after != null && (typeof page.after !== 'string' || !page.after.length || page.after.length > 512)))
    throw new PublicError('BAD_USER_INPUT');
  return { first, ...(page.after == null ? {} : { after: page.after }) };
}

export function mapCaseConnection(value: unknown, first: number): CaseConnection {
  const result = value as { nodes?: unknown[]; pageInfo?: { endCursor?: unknown; hasNextPage?: unknown } } | null;
  const info = result?.pageInfo;
  if (!result || !Array.isArray(result.nodes) || result.nodes.length > first || !info ||
      typeof info.hasNextPage !== 'boolean' || typeof info.endCursor !== 'string' || info.endCursor.length > 512 ||
      (info.hasNextPage && (!info.endCursor || result.nodes.length !== first)) ||
      (!result.nodes.length && info.endCursor)) throw new PublicError('SERVICE_UNAVAILABLE');
  return { nodes: result.nodes.map(mapCase),
    pageInfo: { endCursor: info.endCursor || null, hasNextPage: info.hasNextPage } };
}
