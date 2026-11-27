import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { ChannelModel, ConfirmChannel, ConsumeMessage } from 'amqplib';
import { AmqpConnection } from '../../src/tracking/amqp-connection';

class FakeChannel extends EventEmitter {
  consumer?: (message: ConsumeMessage | null) => void;
  closed = false;
  constructor(private readonly consumeGate: Promise<void> = Promise.resolve()) { super(); }
  async assertQueue(): Promise<{ queue: string }> { return { queue: 'reply.private' }; }
  async consume(_queue: string, callback: (message: ConsumeMessage | null) => void): Promise<{ consumerTag: string }> {
    this.consumer = callback;
    await this.consumeGate;
    return { consumerTag: 'consumer-1' };
  }
  async deleteQueue(): Promise<unknown> { return {}; }
  async close(): Promise<void> { this.closed = true; this.emit('close'); }
}

class FakeConnection extends EventEmitter {
  closed = false;
  constructor(readonly channel: FakeChannel) { super(); }
  async createConfirmChannel(): Promise<ConfirmChannel> { return this.channel as unknown as ConfirmChannel; }
  async close(): Promise<void> { this.closed = true; this.emit('close'); }
}

describe('AmqpConnection', () => {
  const onReply = jest.fn();
  const onReturn = jest.fn();
  afterEach(() => { onReply.mockClear(); onReturn.mockClear(); });

  it('comparte conexión concurrente y espera a que el consumidor esté listo', async () => {
    const gate = deferred<void>();
    const connection = new FakeConnection(new FakeChannel(gate.promise));
    const connect = jest.fn(async () => connection as unknown as ChannelModel);
    const transport = new AmqpConnection('amqp://private', jest.fn(), connect);
    const first = transport.ensureReady(onReply, onReturn);
    const second = transport.ensureReady(onReply, onReturn);
    let ready = false;
    void first.then(() => { ready = true; });
    await waitFor(() => connection.channel.consumer !== undefined);
    await Promise.resolve();
    expect(ready).toBe(false);
    gate.resolve();
    const [a, b] = await Promise.all([first, second]);
    expect(a).toBe(b);
    expect(connect).toHaveBeenCalledTimes(1);
    await transport.close();
    expect(connection.channel.closed).toBe(true);
  });

  it('cierra una conexión que termina de abrir después de close', async () => {
    const gate = deferred<ChannelModel>();
    const connection = new FakeConnection(new FakeChannel());
    const transport = new AmqpConnection('amqp://private', jest.fn(), () => gate.promise);
    const opening = transport.ensureReady(onReply, onReturn);
    const closed = transport.close();
    gate.resolve(connection as unknown as ChannelModel);
    await closed;
    await expect(opening).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });
    expect(connection.closed).toBe(true);
  });

  it('invalida consumidor cancelado y reconecta en una petición explícita posterior', async () => {
    const first = new FakeConnection(new FakeChannel());
    const second = new FakeConnection(new FakeChannel());
    const connect = jest.fn<() => Promise<ChannelModel>>().mockResolvedValueOnce(first as unknown as ChannelModel).mockResolvedValueOnce(second as unknown as ChannelModel);
    const failed = jest.fn();
    const transport = new AmqpConnection('amqp://private', failed, connect);
    await transport.ensureReady(onReply, onReturn);
    first.channel.consumer?.(null);
    expect(failed).toHaveBeenCalledTimes(1);
    await transport.ensureReady(onReply, onReturn);
    expect(connect).toHaveBeenCalledTimes(2);
    await transport.close();
  });

  it('permite otra apertura tras un fallo de conexión', async () => {
    const connection = new FakeConnection(new FakeChannel());
    const connect = jest.fn<() => Promise<ChannelModel>>().mockRejectedValueOnce(new Error('private')).mockResolvedValueOnce(connection as unknown as ChannelModel);
    const transport = new AmqpConnection('amqp://private', jest.fn(), connect);
    await expect(transport.ensureReady(onReply, onReturn)).rejects.toMatchObject({
      extensions: { code: 'SERVICE_UNAVAILABLE' },
    });
    await transport.ensureReady(onReply, onReturn);
    expect(connect).toHaveBeenCalledTimes(2);
    await transport.close();
  });
});

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let i = 0; i < 20 && !predicate(); i++) await new Promise((resolve) => setTimeout(resolve, 0));
  if (!predicate()) throw new Error('La apertura AMQP no avanzó.');
}
