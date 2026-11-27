export interface TrackingConfig { url: string; timeoutMs: number }

/** Configuración privada del broker; nunca registra URL ni credenciales. */
export function loadTrackingConfig(env: NodeJS.ProcessEnv, production: boolean): TrackingConfig | undefined {
  if (!env.TRACKING_AMQP_URL) return undefined;
  try {
    const raw = env.TRACKING_AMQP_URL;
    const url = new URL(raw);
    const port = url.port ? Number(url.port) : 5672;
    const timeoutMs = env.TRACKING_RPC_TIMEOUT_MS === undefined ? 3000 : Number(env.TRACKING_RPC_TIMEOUT_MS);
    if (!['amqp:', 'amqps:'].includes(url.protocol) || !url.hostname || !url.username || !url.password ||
      url.hash || url.search || /[\s\u0000-\u001f]/.test(raw) || port < 1 || port > 65535 ||
      (url.pathname.match(/\//g)?.length ?? 0) > 1 ||
      !Number.isInteger(timeoutMs) || timeoutMs < 50 || timeoutMs > 5000 ||
      (production && url.protocol !== 'amqps:')) throw new Error();
    decodeURIComponent(url.pathname);
    return { url: raw, timeoutMs };
  } catch { throw new Error('La conexión de seguimiento requiere URL AMQP privada, credenciales, plazo válido y TLS en producción.'); }
}
