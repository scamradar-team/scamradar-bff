import { loadTrackingConfig, type TrackingConfig } from './tracking/config';
import { loadConnections, type ServiceConfig } from './connections/config';
export const CONFIG = Symbol('CONFIG');

export interface AppConfig extends ServiceConfig {
  tracking?: TrackingConfig;
  production: boolean;
  port: number;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  jwtTtlSeconds: number;
  allowedOrigins: string[];
  accountsProtoPath?: string;
  accountsService: string;
  accountsTarget?: string;
  accountsToken?: string;
  accountsCaPath?: string;
  accountsAllowInsecure: boolean;
}

function integer(value: string | undefined, fallback: number, min: number, max: number): number {
  const result = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(result) || result < min || result > max) throw new Error('Configuración numérica inválida.');
  return result;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const secret = env.JWT_SECRET ?? '';
  if (Buffer.byteLength(secret) < 32) throw new Error('JWT_SECRET requiere al menos 32 bytes.');
  const production = env.NODE_ENV === 'production';
  const origins = (env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((value) => value.trim());
  for (const origin of origins) {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || !['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('CORS_ORIGINS requiere orígenes HTTP/HTTPS explícitos.');
    }
    if (production && parsed.protocol !== 'https:') throw new Error('Producción requiere orígenes HTTPS.');
  }
  const configured = Boolean(env.ACCOUNTS_PROTO_PATH || env.ACCOUNTS_GRPC_TARGET);
  const insecure = env.ACCOUNTS_ALLOW_INSECURE === 'true';
  if (configured && (!env.ACCOUNTS_PROTO_PATH || !env.ACCOUNTS_GRPC_TARGET ||
    (env.ACCOUNTS_INTERNAL_TOKEN?.length ?? 0) < 32 || (!env.ACCOUNTS_CA_PATH && !insecure))) {
    throw new Error('La conexión de cuentas requiere contrato, destino, credencial y configuración TLS.');
  }
  if (production && insecure) throw new Error('La conexión de cuentas en producción requiere TLS.');
  return {
    ...loadConnections(env, production), tracking: loadTrackingConfig(env, production), production, port: integer(env.PORT, 3000, 1, 65535), jwtSecret: secret,
    jwtIssuer: env.JWT_ISSUER || 'scamradar-bff', jwtAudience: env.JWT_AUDIENCE || 'scamradar-web',
    jwtTtlSeconds: integer(env.JWT_TTL_SECONDS, 900, 60, 900), allowedOrigins: origins,
    accountsProtoPath: env.ACCOUNTS_PROTO_PATH, accountsTarget: env.ACCOUNTS_GRPC_TARGET,
    accountsService: env.ACCOUNTS_GRPC_SERVICE || 'scamradar.analysis.v1.AccountService',
    accountsToken: env.ACCOUNTS_INTERNAL_TOKEN, accountsCaPath: env.ACCOUNTS_CA_PATH,
    accountsAllowInsecure: insecure,
  };
}
