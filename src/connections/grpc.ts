import { readFileSync } from 'node:fs';
import { Client, credentials, loadPackageDefinition, Metadata, status,
  type GrpcObject, type ServiceClientConstructor, type ServiceDefinition } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { PublicError, type PublicCode } from '../security/errors';
import type { RequestContext } from '../security/identity';
import type { GrpcEndpoint } from './config';

export class GrpcConnection {
  private readonly client: Client;
  private readonly methods: ServiceDefinition;
  constructor(private readonly endpoint: GrpcEndpoint, proto: string, packageName: string, serviceName: string) {
    const loaded = loadPackageDefinition(loadSync(proto, { enums: String, defaults: true, oneofs: true }));
    let namespace: GrpcObject = loaded;
    for (const part of packageName.split('.')) namespace = namespace[part] as GrpcObject;
    const service = namespace[serviceName] as ServiceClientConstructor;
    this.methods = service.service;
    this.client = new Client(endpoint.target, endpoint.caPath
      ? credentials.createSsl(readFileSync(endpoint.caPath)) : credentials.createInsecure());
  }
  call(method: string, input: object, context: RequestContext): Promise<unknown> {
    if (!context.identity) return Promise.reject(new PublicError('UNAUTHENTICATED'));
    if (context.deadline <= Date.now()) return Promise.reject(new PublicError('TIMEOUT'));
    const metadata = new Metadata();
    metadata.set('x-internal-token', this.endpoint.token);
    metadata.set('x-correlation-id', context.correlationId);
    metadata.set('x-scamradar-identity', JSON.stringify(context.identity));
    const operation = this.methods[method];
    if (!operation) return Promise.reject(new PublicError('SERVICE_UNAVAILABLE'));
    return new Promise((resolve, reject) => {
      this.client.makeUnaryRequest(operation.path, operation.requestSerialize, operation.responseDeserialize,
        input, metadata, { deadline: new Date(Math.min(context.deadline, Date.now() + 3000)) }, (error, result) => {
          if (!error) { resolve(result); return; }
          const codes: Record<number, PublicCode> = {
            [status.INVALID_ARGUMENT]: 'BAD_USER_INPUT', [status.NOT_FOUND]: 'NOT_FOUND',
            [status.UNAUTHENTICATED]: 'UNAUTHENTICATED', [status.DEADLINE_EXCEEDED]: 'TIMEOUT',
            [status.ABORTED]: 'CONFLICT', [status.ALREADY_EXISTS]: 'CONFLICT',
            [status.FAILED_PRECONDITION]: 'CONFLICT', [status.PERMISSION_DENIED]: 'NOT_FOUND',
            [status.UNAVAILABLE]: 'SERVICE_UNAVAILABLE', [status.UNIMPLEMENTED]: 'SERVICE_UNAVAILABLE',
            [status.CANCELLED]: 'SERVICE_UNAVAILABLE',
          };
          reject(new PublicError(codes[error.code] ?? 'INTERNAL_ERROR'));
        });
    });
  }
  close(): void { this.client.close(); }
}
