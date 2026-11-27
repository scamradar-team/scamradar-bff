import { PublicError } from '../security/errors';
import { isRecord } from './rpc-envelope';
import type { Connection, FollowedDomain, Notification, NotificationRead, UnfollowResult } from './types';

// Una respuesta que no cumple el contrato se trata como servicio no disponible, sin exponer su contenido.
const invalid = () => new PublicError('SERVICE_UNAVAILABLE');
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
const instant = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));
const iso = (value: string) => new Date(value).toISOString();

export function followedDomain(value: unknown): FollowedDomain {
  if (!isRecord(value) || !text(value.id, 128) || !text(value.domain, 253) || !instant(value.createdAt)) throw invalid();
  return { id: value.id, domain: value.domain, createdAt: iso(value.createdAt) };
}

export function notification(value: unknown): Notification {
  if (!isRecord(value) || !text(value.id, 128) || !['ANALYSIS_COMPLETED', 'DOMAIN_REPORT_VALIDATED'].includes(value.type as string) ||
    (value.domain !== null && !text(value.domain, 253)) || (value.caseId !== null && !text(value.caseId, 128)) ||
    typeof value.message !== 'string' || value.message.length > 500 || !instant(value.createdAt) ||
    (value.readAt !== null && !instant(value.readAt))) throw invalid();
  return {
    id: value.id, type: value.type as Notification['type'], domain: value.domain as string | null,
    caseId: value.caseId as string | null, message: value.message, createdAt: iso(value.createdAt),
    readAt: value.readAt === null ? null : iso(value.readAt as string),
  };
}

export function notificationRead(value: unknown): NotificationRead {
  if (!isRecord(value) || !text(value.id, 128) || !instant(value.readAt)) throw invalid();
  return { id: value.id, readAt: iso(value.readAt) };
}

export function unfollowResult(value: unknown): UnfollowResult {
  if (!isRecord(value) || !text(value.domain, 253) || typeof value.removed !== 'boolean') throw invalid();
  return { domain: value.domain, removed: value.removed };
}

/** Valida una página `{ nodes, pageInfo }` y transforma cada nodo con `map`. */
export function connection<T>(value: unknown, map: (node: unknown) => T, limit: number): Connection<T> {
  const info = isRecord(value) ? value.pageInfo : undefined;
  if (!isRecord(value) || !Array.isArray(value.nodes) || value.nodes.length > limit || !isRecord(info) ||
    typeof info.hasNextPage !== 'boolean' || (info.endCursor !== null && !text(info.endCursor, 512)) ||
    (info.hasNextPage && info.endCursor === null)) throw invalid();
  return { nodes: value.nodes.map(map), pageInfo: { endCursor: info.endCursor as string | null, hasNextPage: info.hasNextPage } };
}
