import type { IdentityContext } from '../security/identity';

export interface TrackingRequest {
  schemaVersion: 1;
  requestId: string;
  operation: string;
  correlationId: string;
  deadlineAt: string;
  identity: IdentityContext;
  payload: Record<string, unknown>;
}

export interface TrackingReply {
  schemaVersion: number;
  requestId: string;
  correlationId: string;
  data: Record<string, unknown> | null;
  error: { code: string; retryable: boolean } | null;
}
