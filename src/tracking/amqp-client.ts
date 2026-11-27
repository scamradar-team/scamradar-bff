import { randomUUID } from 'node:crypto';
import type { ConfirmChannel } from 'amqplib';
import { PublicError } from '../security/errors';
import type { IdentityContext } from '../security/identity';
import { AmqpConnection, RPC_EXCHANGE, RPC_ROUTING_KEY } from './amqp-connection';
import { parseTrackingReply } from './amqp-replies';
import type { TrackingRequest } from './protocol';

export interface AmqpTrackingOptions { url: string; timeoutMs: number }
export interface AmqpTransport {
  ensureReady(
    onReply: (content: Buffer, correlationId: string) => void,
    onReturn: (correlationId: string) => void,
  ): Promise<ConfirmChannel>;
  readonly replyTo: string;
  close(): Promise<void>;
}
type Pending = { identityCorrelationId: string; timer: NodeJS.Timeout; resolve(data: unknown): void; reject(error: Error): void };
type TransportFactory = (onFailure: () => void) => AmqpTransport;

export class AmqpTrackingClient {
  private readonly pending = new Map<string, Pending>();
  private readonly transport: AmqpTransport;
  private closed = false;

  constructor(options: AmqpTrackingOptions, factory?: TransportFactory) {
    this.transport = factory?.(() => this.rejectPending()) ??
      new AmqpConnection(options.url, () => this.rejectPending());
    this.timeoutMs = options.timeoutMs;
  }

  private readonly timeoutMs: number;

  async call(operation: string, payload: Record<string, unknown>, identity: IdentityContext, deadline: number): Promise<unknown> {
    if (this.closed) throw new PublicError('SERVICE_UNAVAILABLE');
    if (this.pending.size >= 100) throw new PublicError('RATE_LIMITED');
    const startedAt = Date.now();
    const deadlineAt = Math.min(deadline, startedAt + this.timeoutMs);
    const remaining = deadlineAt - startedAt;
    if (!Number.isFinite(deadlineAt) || remaining <= 0) throw new PublicError('TIMEOUT');
    const requestId = randomUUID();
    const promise = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new PublicError('TIMEOUT'));
      }, remaining);
      this.pending.set(requestId, { identityCorrelationId: identity.correlationId, timer, resolve, reject });
      void this.publish(requestId, operation, payload, identity, deadlineAt);
    });
    return promise;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.rejectPending();
    await this.transport.close();
  }

  private async publish(
    requestId: string, operation: string, payload: Record<string, unknown>, identity: IdentityContext,
    deadlineAt: number,
  ): Promise<void> {
    try {
      const channel = await this.transport.ensureReady(
        (content, correlationId) => this.onReply(content, correlationId),
        (correlationId) => this.rejectOne(correlationId, new PublicError('SERVICE_UNAVAILABLE')),
      );
      const entry = this.pending.get(requestId);
      if (!entry || this.closed) return;
      const expiresIn = Math.ceil(deadlineAt - Date.now());
      if (expiresIn <= 0) { this.rejectOne(requestId, new PublicError('TIMEOUT')); return; }
      const message: TrackingRequest = {
        schemaVersion: 1, requestId, operation, correlationId: identity.correlationId,
        deadlineAt: new Date(deadlineAt).toISOString(), identity, payload,
      };
      channel.publish(RPC_EXCHANGE, RPC_ROUTING_KEY, Buffer.from(JSON.stringify(message)), {
        messageId: requestId, correlationId: requestId, replyTo: this.transport.replyTo,
        expiration: String(expiresIn), contentType: 'application/json', mandatory: true,
      }, (error) => {
        if (error) this.rejectOne(requestId, new PublicError('SERVICE_UNAVAILABLE'));
      });
    } catch {
      this.rejectOne(requestId, new PublicError('SERVICE_UNAVAILABLE'));
    }
  }

  private onReply(content: Buffer, correlationId: string): void {
    const entry = this.pending.get(correlationId);
    if (!entry) return;
    try {
      const data = parseTrackingReply(content, correlationId, entry.identityCorrelationId);
      this.resolveOne(correlationId, data);
    } catch (error) {
      this.rejectOne(correlationId, error instanceof PublicError ? error : new PublicError('SERVICE_UNAVAILABLE'));
    }
  }

  private resolveOne(id: string, data: unknown): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(id);
    entry.resolve(data);
  }

  private rejectOne(id: string, error: Error): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(id);
    entry.reject(error);
  }

  private rejectPending(): void {
    for (const id of this.pending.keys()) this.rejectOne(id, new PublicError('SERVICE_UNAVAILABLE'));
  }
}
