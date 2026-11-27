import { Inject, Injectable } from '@nestjs/common';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import { TRACKING_GATEWAY, type TrackingGateway } from './gateway';
import { domainInput, identifier, pageInput, type TrackingArgs } from './input';
import { connection, followedDomain, markedRead, notification, unfollowedDomain } from './mapping';

export const TRACKING_OPERATIONS = new Set(['followedDomains', 'notifications', 'followDomain', 'unfollowDomain', 'markNotificationRead']);

@Injectable()
export class TrackingOperations {
  constructor(@Inject(TRACKING_GATEWAY) private readonly gateway: TrackingGateway) {}

  async execute(operation: string, args: TrackingArgs, context: RequestContext): Promise<unknown> {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    if (context.deadline <= Date.now()) throw new PublicError('TIMEOUT');
    const call = (name: string, payload: Record<string, unknown>) =>
      this.gateway.call(name, payload, context.identity!, context.deadline);
    if (operation === 'followedDomains' || operation === 'notifications') {
      const page = pageInput(args.page);
      const raw = await call(operation === 'notifications' ? 'ListNotifications' : 'ListFollowedDomains', { page });
      return operation === 'notifications' ? connection(raw, Number(page.first), notification)
        : connection(raw, Number(page.first), followedDomain);
    }
    if (operation === 'followDomain' || operation === 'unfollowDomain') {
      const raw = await call(operation === 'followDomain' ? 'FollowDomain' : 'UnfollowDomain', { domain: domainInput(args.input) });
      return operation === 'followDomain' ? followedDomain(raw) : unfollowedDomain(raw);
    }
    if (operation === 'markNotificationRead') {
      const id = identifier(args.id);
      const current = notification(await call('GetNotification', { id }));
      if (current.id !== id) throw new PublicError('SERVICE_UNAVAILABLE');
      const readAt = markedRead(await call('MarkNotificationRead', { id }), id);
      return { ...current, readAt };
    }
    throw new PublicError('SERVICE_UNAVAILABLE');
  }

  close(): Promise<void> { return this.gateway.close(); }
}
