import { status } from '@grpc/grpc-js';
import { PublicError } from '../security/errors';

export function mapGrpcError(code: number, operation: string): PublicError {
  if (code === status.DEADLINE_EXCEEDED) return new PublicError('TIMEOUT');
  if ([status.UNAVAILABLE, status.UNIMPLEMENTED, status.CANCELLED].includes(code)) {
    return new PublicError('SERVICE_UNAVAILABLE');
  }
  if (operation === 'Register' && [status.ALREADY_EXISTS, status.INVALID_ARGUMENT].includes(code)) {
    return new PublicError('REGISTRATION_REJECTED');
  }
  if ([status.NOT_FOUND, status.UNAUTHENTICATED].includes(code)) {
    return new PublicError(operation === 'Authenticate' ? 'UNAUTHENTICATED' : 'NOT_FOUND');
  }
  return new PublicError('INTERNAL_ERROR');
}
