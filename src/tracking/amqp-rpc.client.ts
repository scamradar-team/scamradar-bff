import { randomUUID } from 'node:crypto';
import { connect, type ChannelModel, type ConfirmChannel, type ConsumeMessage } from 'amqplib';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import type { AmqpEndpoint } from './config';
import { parseReply, replyError } from './rpc-envelope';

/** Topología acordada en scamradar-tracking/contracts/README.md; la declara tracking. */
export const RPC_EXCHANGE = 'scamradar.rpc';
export const RPC_ROUTING_KEY = 'tracking.request.v1';
export type Connector = (url: string, options: object) => Promise<ChannelModel>;

interface Pending {
  correlationId: string;
  resolve(data: Record<string, unknown>): void;
  reject(error: Error): void;
  timer: NodeJS.Timeout;
}
interface Session { model: ChannelModel; channel: ConfirmChannel; replyQueue: string }

/**
 * Cliente de petición/respuesta sobre RabbitMQ, sin el sobre privado de @nestjs/microservices.
 * Usa una cola de respuesta exclusiva, `message_id = correlation_id = requestId`, confirmación de
 * publicación y `mandatory` para detectar peticiones sin destino. No reintenta automáticamente:
 * ante timeout responde TIMEOUT y descarta respuestas tardías, duplicadas o ajenas.
 */
export class AmqpRpcClient {
  private readonly pending = new Map<string, Pending>();
  private session?: Promise<Session>;
  private current?: ChannelModel;
  private closed = false;

  constructor(private readonly endpoint: AmqpEndpoint, private readonly connector: Connector = connect) {}

  /**
   * Envía una operación y espera su `data`.
   * @param operation nombre de la operación del contrato (p. ej. FollowDomain).
   * @param payload contenido validado de la operación.
   * @param context identidad verificada, correlación y plazo de la solicitud HTTP.
   * @throws PublicError TIMEOUT, SERVICE_UNAVAILABLE o el código de negocio traducido.
   */
  async request(operation: string, payload: object, context: RequestContext): Promise<Record<string, unknown>> {
    const identity = context.identity;
    if (!identity) throw new PublicError('UNAUTHENTICATED');
    const deadline = Math.min(context.deadline, Date.now() + this.endpoint.timeoutMs);
    if (deadline <= Date.now()) throw new PublicError('TIMEOUT');
    let session: Session;
    try { session = await this.open(); } catch { throw new PublicError('SERVICE_UNAVAILABLE'); }
    const requestId = randomUUID();
    const message = {
      schemaVersion: 1, requestId, operation, correlationId: context.correlationId,
      deadlineAt: new Date(deadline).toISOString(), payload,
      identity: { subjectId: identity.subjectId, role: identity.role, correlationId: context.correlationId, authVersion: 1 },
    };
    return new Promise((resolve, reject) => {
      const wait = deadline - Date.now();
      if (wait <= 0) { reject(new PublicError('TIMEOUT')); return; }
      const timer = setTimeout(() => this.settle(requestId, new PublicError('TIMEOUT')), wait);
      this.pending.set(requestId, { correlationId: context.correlationId, resolve, reject, timer });
      try {
        session.channel.publish(RPC_EXCHANGE, RPC_ROUTING_KEY, Buffer.from(JSON.stringify(message)), {
          messageId: requestId, correlationId: requestId, replyTo: session.replyQueue, mandatory: true,
          expiration: String(wait), contentType: 'application/json',
        }, (error) => { if (error) this.settle(requestId, new PublicError('SERVICE_UNAVAILABLE')); });
      } catch {
        this.settle(requestId, new PublicError('SERVICE_UNAVAILABLE'));
      }
    });
  }

  /** Cierra la conexión y rechaza las peticiones pendientes. */
  async close(): Promise<void> {
    this.closed = true;
    this.rejectAll();
    const session = this.session;
    this.session = undefined;
    this.current = undefined;
    if (session) await session.then((value) => value.model.close()).catch(() => undefined);
  }

  /** Cantidad de peticiones esperando respuesta. */
  get pendingCount(): number { return this.pending.size; }

  private open(): Promise<Session> {
    if (this.closed) return Promise.reject(new Error('Cliente cerrado.'));
    this.session ??= this.connect().catch((error: unknown) => { this.session = undefined; throw error; });
    return this.session;
  }

  private async connect(): Promise<Session> {
    const model = await this.connector(this.endpoint.url, { clientProperties: { connection_name: 'scamradar-bff' }, timeout: 3000 });
    try {
      const channel = await model.createConfirmChannel();
      const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true, durable: false });
      await channel.consume(queue, (message) => { if (message) this.onReply(message); }, { noAck: true });
      channel.on('return', (message: ConsumeMessage) =>
        this.settle(String(message.properties.correlationId ?? ''), new PublicError('SERVICE_UNAVAILABLE')));
      const drop = () => this.drop(model);
      for (const emitter of [model, channel]) { emitter.on('close', drop); emitter.on('error', drop); }
      this.current = model;
      return { model, channel, replyQueue: queue };
    } catch (error) {
      await model.close().catch(() => undefined);
      throw error;
    }
  }

  // Invalida la sesión caída para reconectar en la próxima petición; ignora eventos de sesiones antiguas.
  private drop(model: ChannelModel): void {
    if (this.current !== model) return;
    this.current = undefined;
    this.session = undefined;
    this.rejectAll();
    model.close().catch(() => undefined);
  }

  private onReply(message: ConsumeMessage): void {
    const requestId = String(message.properties.correlationId ?? '');
    const entry = this.pending.get(requestId);
    if (!entry) return;
    try {
      const reply = parseReply(message.content, requestId, entry.correlationId);
      if (reply.error) this.settle(requestId, replyError(reply.error));
      else this.settle(requestId, null, reply.data!);
    } catch {
      this.settle(requestId, new PublicError('SERVICE_UNAVAILABLE'));
    }
  }

  private settle(requestId: string, error: Error | null, data?: Record<string, unknown>): void {
    const entry = this.pending.get(requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(requestId);
    if (error) entry.reject(error);
    else entry.resolve(data!);
  }

  private rejectAll(): void {
    for (const requestId of [...this.pending.keys()]) this.settle(requestId, new PublicError('SERVICE_UNAVAILABLE'));
  }
}
