import { PublicError } from '../security/errors';
import type { IdentityContext } from '../security/identity';
import type { AppConfig } from '../config';
import { AmqpTrackingClient } from './amqp-client';

export const TRACKING_GATEWAY = Symbol('TRACKING_GATEWAY');
export interface TrackingGateway {
  call(operation: string, payload: Record<string, unknown>, identity: IdentityContext, deadline: number): Promise<unknown>;
  close(): Promise<void>;
}

export class UnavailableTrackingGateway implements TrackingGateway {
  async call(): Promise<never> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async close(): Promise<void> {}
}

export function createTrackingGateway(config: AppConfig): TrackingGateway {
  return config.tracking ? new AmqpTrackingClient(config.tracking) : new UnavailableTrackingGateway();
}
