/** Conexión AMQP hacia scamradar-tracking. La URL contiene credenciales y nunca se registra. */
export interface AmqpEndpoint { url: string; timeoutMs: number }

const DEFAULT_TIMEOUT_MS = 5000;
const INVALID = 'La conexión de seguimiento requiere URL AMQP con credenciales y un timeout entre 500 y 9000 ms.';

/**
 * Lee TRACKING_AMQP_URL y TRACKING_RPC_TIMEOUT_MS.
 * @returns undefined si TRACKING_AMQP_URL está vacía; el BFF responde SERVICE_UNAVAILABLE en esas operaciones.
 * @throws Error ante una URL inválida, sin credenciales, sin TLS en producción o un timeout fuera de rango.
 */
export function loadTrackingConnection(env: NodeJS.ProcessEnv, production: boolean): AmqpEndpoint | undefined {
  const url = env.TRACKING_AMQP_URL;
  if (!url) return undefined;
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error(INVALID); }
  const raw = env.TRACKING_RPC_TIMEOUT_MS;
  const timeoutMs = raw === undefined || raw === '' ? DEFAULT_TIMEOUT_MS : Number(raw);
  if (!['amqp:', 'amqps:'].includes(parsed.protocol) || !parsed.hostname || !parsed.username || !parsed.password ||
    (production && parsed.protocol !== 'amqps:') || !Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > 9000) {
    throw new Error(INVALID);
  }
  return { url, timeoutMs };
}
