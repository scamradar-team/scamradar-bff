import { PublicError } from '../security/errors';

function fail(): never { throw new PublicError('SERVICE_UNAVAILABLE'); }
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.length || value.length > max) return fail();
  return value;
}
function date(value: unknown): string {
  const result = text(value, 64);
  if (!/^\d{4}-\d{2}-\d{2}T.+Z$/.test(result) || !Number.isFinite(Date.parse(result))) return fail();
  return result;
}
function domain(value: unknown): string {
  const result = text(value, 253);
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(result)) return fail();
  return result;
}
export function followedDomain(value: unknown) {
  const row = object(value);
  return { id: text(row.id, 128), domain: domain(row.domain), createdAt: date(row.createdAt) };
}
export function notification(value: unknown) {
  const row = object(value);
  return { id: text(row.id, 128), domain: row.domain === null ? null : domain(row.domain),
    message: text(row.message, 500), createdAt: date(row.createdAt), readAt: row.readAt === null ? null : date(row.readAt) };
}
export function connection<T>(value: unknown, first: number, map: (value: unknown) => T) {
  const row = object(value), info = object(row.pageInfo);
  if (!Array.isArray(row.nodes) || row.nodes.length > first || typeof info.hasNextPage !== 'boolean' ||
    (info.endCursor !== null && (typeof info.endCursor !== 'string' || !info.endCursor.length || info.endCursor.length > 512)) ||
    (info.hasNextPage && !info.endCursor)) return fail();
  return { nodes: row.nodes.map(map), pageInfo: { endCursor: info.endCursor as string | null, hasNextPage: info.hasNextPage } };
}
export function unfollowedDomain(value: unknown) {
  const row = object(value);
  if (typeof row.removed !== 'boolean') return fail();
  return { domain: domain(row.domain), removed: row.removed };
}
export function markedRead(value: unknown, id: string): string {
  const row = object(value);
  if (row.id !== id) return fail();
  return date(row.readAt);
}
