import { EventEmitter } from 'node:events';
import { jest } from '@jest/globals';
import type { ChannelModel } from 'amqplib';

/** Mensaje publicado por el cliente, con el sobre ya decodificado. */
export interface Published {
  exchange: string; routingKey: string;
  body: { requestId: string; correlationId: string; operation: string; payload: Record<string, unknown>; [key: string]: unknown };
  options: { correlationId: string; messageId: string; replyTo: string; [key: string]: unknown };
}
export type Responder = (message: Published, channel: FakeChannel) => void;
/** Datos de respuesta fijos o calculados a partir del mensaje publicado. */
export type ReplyData = Record<string, unknown> | unknown[] | null | ((message: Published) => unknown);

/** Doble de canal con confirmación: registra publicaciones y permite simular respuestas. */
export class FakeChannel extends EventEmitter {
  readonly published: Published[] = [];
  confirmError: Error | null = null;
  private consumer?: (message: unknown) => void;
  constructor(public responder: Responder = () => undefined) { super(); }
  async assertQueue() { return { queue: 'amq.gen-reply', messageCount: 0, consumerCount: 0 }; }
  async consume(_queue: string, handler: (message: unknown) => void) { this.consumer = handler; return { consumerTag: 'reply' }; }
  publish(exchange: string, routingKey: string, content: Buffer, options: Published['options'],
    callback?: (error: Error | null) => void): boolean {
    const message = { exchange, routingKey, body: JSON.parse(content.toString('utf8')), options };
    this.published.push(message);
    queueMicrotask(() => { callback?.(this.confirmError); if (!this.confirmError) this.responder(message, this); });
    return true;
  }
  /** Entrega una respuesta en la cola privada; `body` puede ser texto inválido. */
  reply(correlationId: string | undefined, body: unknown): void {
    const content = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    this.consumer?.({ content, properties: { correlationId }, fields: {} });
  }
}

export class FakeModel extends EventEmitter {
  closed = 0;
  constructor(readonly channel: FakeChannel) { super(); }
  async createConfirmChannel() { return this.channel; }
  async close() { this.closed += 1; }
}

/** Broker simulado: cada conexión nueva reutiliza el mismo canal para inspeccionarlo. */
export function fakeBroker(responder?: Responder) {
  const channel = new FakeChannel(responder);
  const models: FakeModel[] = [];
  const connector = jest.fn(async () => {
    const model = new FakeModel(channel);
    models.push(model);
    return model as unknown as ChannelModel;
  });
  return { channel, models, connector };
}

export function okReply(message: Published, data: unknown) {
  return { schemaVersion: 1, requestId: message.body.requestId, correlationId: message.body.correlationId, data, error: null };
}
export function errorReply(message: Published, code: string) {
  return { schemaVersion: 1, requestId: message.body.requestId, correlationId: message.body.correlationId,
    data: null, error: { code, retryable: false } };
}
/** Responde siempre con `data` (o con el resultado de la función). */
export function answer(data: ReplyData): Responder {
  return (message, channel) => channel.reply(message.options.correlationId,
    okReply(message, typeof data === 'function' ? (data as (m: Published) => unknown)(message) : data));
}
