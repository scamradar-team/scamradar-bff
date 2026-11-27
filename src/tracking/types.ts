import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';

/** Dominio seguido por el usuario autenticado. */
export interface FollowedDomain { id: string; domain: string; createdAt: string }
export type NotificationType = 'ANALYSIS_COMPLETED' | 'DOMAIN_REPORT_VALIDATED';
/** Aviso interno; `domain` o `caseId` pueden faltar según el origen del evento. */
export interface Notification {
  id: string; type: NotificationType; domain: string | null; caseId: string | null;
  message: string; createdAt: string; readAt: string | null;
}
export interface PageInfo { endCursor: string | null; hasNextPage: boolean }
export interface Connection<T> { nodes: T[]; pageInfo: PageInfo }
export interface UnfollowResult { domain: string; removed: boolean }
export interface NotificationRead { id: string; readAt: string }

/** Campos GraphQL atendidos por el servicio de seguimiento. */
export const TRACKING_FIELDS = ['followedDomains', 'followDomain', 'unfollowDomain', 'notifications', 'markNotificationRead'] as const;
export type TrackingField = typeof TRACKING_FIELDS[number];
export interface TrackingArgs { input?: unknown; id?: unknown; page?: unknown; unreadOnly?: unknown }

export function isTrackingField(field: string): field is TrackingField {
  return (TRACKING_FIELDS as readonly string[]).includes(field);
}

/** Puerto de seguimiento usado por las operaciones GraphQL. */
export interface TrackingGateway {
  execute(field: TrackingField, args: TrackingArgs, context: RequestContext): Promise<unknown>;
  close?(): Promise<void> | void;
}

/** Se usa cuando el BFF arranca sin conexión de seguimiento configurada. */
export class UnavailableTrackingGateway implements TrackingGateway {
  async execute(): Promise<never> { throw new PublicError('SERVICE_UNAVAILABLE'); }
}
