import { validatePage } from '../reports/pagination';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import { AmqpRpcClient } from './amqp-rpc.client';
import type { AmqpEndpoint } from './config';
import { connection, followedDomain, notification, notificationRead, unfollowResult } from './mapping';
import type { TrackingArgs, TrackingField, TrackingGateway } from './types';
import { domainInput, listPayload, notificationId } from './validation';

/**
 * Adaptador GraphQL → AMQP de seguimiento. La identidad viaja siempre desde el JWT verificado,
 * nunca desde argumentos del cliente; tracking filtra cada operación por ese sujeto.
 */
export class AmqpTrackingGateway implements TrackingGateway {
  private readonly client: AmqpRpcClient;

  constructor(endpoint: AmqpEndpoint, client?: AmqpRpcClient) {
    this.client = client ?? new AmqpRpcClient(endpoint);
  }

  async execute(field: TrackingField, args: TrackingArgs, context: RequestContext): Promise<unknown> {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    const call = (operation: string, payload: object) => this.client.request(operation, payload, context);
    switch (field) {
      case 'followDomain':
        return followedDomain(await call('FollowDomain', { domain: domainInput(args.input) }));
      case 'unfollowDomain':
        return unfollowResult(await call('UnfollowDomain', { domain: domainInput(args.input) }));
      case 'followedDomains':
        return connection(await call('ListFollowedDomains', listPayload(args.page)), followedDomain, validatePage(args.page).first);
      case 'notifications':
        return connection(await call('ListNotifications', listPayload(args.page, args.unreadOnly)), notification,
          validatePage(args.page).first);
      case 'markNotificationRead':
        return notificationRead(await call('MarkNotificationRead', { id: notificationId(args.id) }));
      default:
        throw new PublicError('SERVICE_UNAVAILABLE');
    }
  }

  close(): Promise<void> { return this.client.close(); }
}
