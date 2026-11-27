import amqplib, { type ChannelModel, type ConfirmChannel } from 'amqplib';
import { PublicError } from '../security/errors';

export const RPC_EXCHANGE = 'scamradar.rpc';
export const RPC_ROUTING_KEY = 'tracking.request.v1';
type ConnectAmqp = (url: string, options: { timeout: number }) => Promise<ChannelModel>;

export class AmqpConnection {
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  private replyQueue = '';
  private setup?: Promise<void>;
  private closed = false;

  constructor(
    private readonly url: string,
    private readonly onFailure: () => void,
    private readonly connectAmqp: ConnectAmqp = (url, options) => amqplib.connect(url, options),
  ) {}

  async ensureReady(
    onReply: (content: Buffer, correlationId: string) => void,
    onReturn: (correlationId: string) => void,
  ): Promise<ConfirmChannel> {
    if (this.closed) throw new PublicError('SERVICE_UNAVAILABLE');
    if (!this.setup && this.channel && this.replyQueue) return this.channel;
    if (!this.setup) {
      const setup = this.connect(onReply, onReturn).finally(() => {
        if (this.setup === setup) this.setup = undefined;
      });
      this.setup = setup;
    }
    await this.setup;
    if (this.closed || !this.channel || !this.replyQueue) throw new PublicError('SERVICE_UNAVAILABLE');
    return this.channel;
  }

  get replyTo(): string { return this.replyQueue; }

  async close(): Promise<void> {
    this.closed = true;
    const channel = this.channel;
    const connection = this.connection;
    const replyQueue = this.replyQueue;
    const setup = this.setup;
    this.channel = undefined;
    this.connection = undefined;
    this.replyQueue = '';
    if (channel && replyQueue) await channel.deleteQueue(replyQueue).catch(() => undefined);
    await channel?.close().catch(() => undefined);
    await connection?.close().catch(() => undefined);
    await setup?.catch(() => undefined);
  }

  private async connect(
    onReply: (content: Buffer, correlationId: string) => void,
    onReturn: (correlationId: string) => void,
  ): Promise<void> {
    let connection: ChannelModel | undefined;
    let channel: ConfirmChannel | undefined;
    try {
      const openedConnection = await this.connectAmqp(this.url, { timeout: 5000 });
      connection = openedConnection;
      if (this.closed) { await openedConnection.close(); throw new PublicError('SERVICE_UNAVAILABLE'); }
      this.connection = openedConnection;
      openedConnection.on('error', () => this.fail(openedConnection));
      openedConnection.on('close', () => this.fail(openedConnection));
      const openedChannel = await openedConnection.createConfirmChannel();
      channel = openedChannel;
      if (this.closed || this.connection !== openedConnection) { await openedChannel.close(); throw new PublicError('SERVICE_UNAVAILABLE'); }
      this.channel = openedChannel;
      openedChannel.on('error', () => this.fail(openedConnection));
      openedChannel.on('close', () => this.fail(openedConnection));
      openedChannel.on('return', (message) => onReturn(String(message.properties.correlationId ?? '')));
      const { queue } = await openedChannel.assertQueue('', { exclusive: true, autoDelete: true, durable: false });
      this.replyQueue = queue;
      await openedChannel.consume(queue, (message) => {
        if (!message) { this.fail(openedConnection); return; }
        onReply(message.content, String(message.properties.correlationId ?? ''));
      }, { noAck: true });
      if (this.closed || this.connection !== openedConnection) throw new PublicError('SERVICE_UNAVAILABLE');
    } catch {
      await channel?.close().catch(() => undefined);
      await connection?.close().catch(() => undefined);
      this.reset();
      throw new PublicError('SERVICE_UNAVAILABLE');
    }
  }

  private fail(connection: ChannelModel): void {
    if (this.connection !== connection) return;
    const channel = this.channel;
    this.reset();
    void channel?.close().catch(() => undefined);
    void connection.close().catch(() => undefined);
    this.onFailure();
  }

  private reset(): void {
    this.channel = undefined;
    this.connection = undefined;
    this.replyQueue = '';
  }
}
