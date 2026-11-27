import { loadTrackingConnection, type AmqpEndpoint } from '../tracking/config';
export interface GrpcEndpoint { target: string; token: string; caPath?: string }
export interface RestEndpoint { url: string; token: string }
export interface ServiceConfig { reports?: GrpcEndpoint; investigator?: RestEndpoint; tracking?: AmqpEndpoint }

export function loadConnections(env: NodeJS.ProcessEnv, production: boolean): ServiceConfig {
  let reports: GrpcEndpoint | undefined;
  let investigator: RestEndpoint | undefined;
  const target = env.REPORTS_GRPC_TARGET;
  if (target || env.REPORTS_INTERNAL_TOKEN || env.REPORTS_CA_PATH) {
    if (!target || !/^[a-zA-Z0-9.-]+:[0-9]{1,5}$/.test(target) ||
      Number(target.split(':')[1]) < 1 || Number(target.split(':')[1]) > 65535 ||
      (env.REPORTS_INTERNAL_TOKEN?.length ?? 0) < 32 ||
      (!env.REPORTS_CA_PATH && (production || env.REPORTS_ALLOW_INSECURE !== 'true'))) {
      throw new Error('La conexión de reportes requiere destino, credencial y transporte explícito.');
    }
    reports = { target, token: env.REPORTS_INTERNAL_TOKEN!, caPath: env.REPORTS_CA_PATH || undefined };
  }
  if (env.INVESTIGATOR_URL || env.INVESTIGATOR_INTERNAL_TOKEN) {
    const url = new URL(env.INVESTIGATOR_URL ?? '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash || (production && url.protocol !== 'https:') ||
      (env.INVESTIGATOR_INTERNAL_TOKEN?.length ?? 0) < 32) {
      throw new Error('La conexión de investigación requiere origen HTTP/HTTPS y credencial.');
    }
    investigator = { url: url.origin, token: env.INVESTIGATOR_INTERNAL_TOKEN! };
  }
  return { reports, investigator, tracking: loadTrackingConnection(env, production) };
}
