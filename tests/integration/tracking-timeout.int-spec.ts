import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { openRpcQueueInspector, startBff, testIdentity } from './tracking-helpers';

let api: Awaited<ReturnType<typeof startBff>>;
beforeAll(async () => { api = await startBff(2000); });
afterAll(async () => { await api?.close(); });

test('una lectura AMQP real vence si tracking no tiene consumidor', async () => {
  const observer = await openRpcQueueInspector();
  try {
    const before = await observer.stats();
    expect(before.consumerCount).toBe(0);
    const caller = testIdentity();
    const token = api.tokenFor(caller);
    const pending = api.query(
      '{followedDomains(page:{first:1}){nodes{id}}}',
      {},
      token,
    );
    const queued = await waitForQueueIncrease(observer, before.messageCount);
    expect(queued.consumerCount).toBe(0);
    const response = await pending;
    expect(response.body.errors[0].extensions.code).toBe('TIMEOUT');
  } finally {
    await observer.close();
  }
}, 15000);

async function waitForQueueIncrease(observer: Awaited<ReturnType<typeof openRpcQueueInspector>>, previous: number) {
  const deadline = Date.now() + 1500;
  while (Date.now() < deadline) {
    const stats = await observer.stats();
    if (stats.messageCount > previous) return stats;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('La petición RPC no llegó a la cola durable de tracking.');
}
