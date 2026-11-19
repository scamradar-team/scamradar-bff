import { GraphQLError, type GraphQLFormattedError } from 'graphql';

const messages = {
  CONFLICT: 'El estado o la clave de la solicitud entra en conflicto.',
  BAD_USER_INPUT: 'Revisa los datos ingresados.',
  UNAUTHENTICATED: 'Las credenciales o la sesión no son válidas.',
  FORBIDDEN: 'No tienes permiso para esta operación.',
  NOT_FOUND: 'No se encontró el recurso.',
  REGISTRATION_REJECTED: 'No se pudo completar el registro.',
  RATE_LIMITED: 'Se alcanzó el límite temporal de solicitudes.',
  SERVICE_UNAVAILABLE: 'El servicio no está disponible temporalmente.',
  TIMEOUT: 'La solicitud excedió el tiempo disponible.',
  GRAPHQL_PARSE_FAILED: 'El documento de la solicitud no es válido.',
  GRAPHQL_VALIDATION_FAILED: 'La operación no pertenece al contrato permitido.',
  INTERNAL_ERROR: 'No se pudo completar la solicitud.',
  INTERNAL_SERVER_ERROR: 'No se pudo completar la solicitud.',
} as const;
export type PublicCode = Exclude<keyof typeof messages, 'INTERNAL_SERVER_ERROR'>;

export class PublicError extends GraphQLError {
  constructor(code: PublicCode, retryAfterSeconds?: number) {
    super(messages[code], { extensions: {
      code, retryable: ['RATE_LIMITED', 'TIMEOUT', 'SERVICE_UNAVAILABLE'].includes(code),
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    } });
  }
}

export function formatPublicError(error: GraphQLFormattedError): GraphQLFormattedError {
  const rawCode = error.extensions?.code === 'BAD_REQUEST' ? 'BAD_USER_INPUT' : error.extensions?.code;
  const known = typeof rawCode === 'string' && Object.hasOwn(messages, rawCode);
  const code = known && rawCode !== 'INTERNAL_SERVER_ERROR' ? rawCode as PublicCode : 'INTERNAL_ERROR';
  const retryAfter = error.extensions?.retryAfterSeconds;
  return {
    message: messages[code], ...(error.path ? { path: error.path } : {}),
    extensions: { code, correlationId: error.extensions?.correlationId,
      retryable: ['RATE_LIMITED', 'TIMEOUT', 'SERVICE_UNAVAILABLE'].includes(code),
      ...(typeof retryAfter === 'number' ? { retryAfterSeconds: retryAfter } : {}),
    },
  };
}
