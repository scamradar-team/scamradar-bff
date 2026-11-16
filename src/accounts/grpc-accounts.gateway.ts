import { readFileSync } from 'node:fs';
import { Client, credentials, loadPackageDefinition, Metadata, type ServiceClientConstructor,
  type ServiceDefinition, type ServiceError } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import type { AppConfig } from '../config';
import { PublicError } from '../security/errors';
import type { CallContext, IdentityContext } from '../security/identity';
import { readAccount, type Account } from './account';
import type { AccountsGateway, Credentials } from './accounts.gateway';
import { mapGrpcError } from './grpc-errors';

export class GrpcAccountsGateway implements AccountsGateway {
  private readonly client: Client;
  private readonly methods: ServiceDefinition;

  constructor(private readonly config: AppConfig) {
    const definition = loadPackageDefinition(loadSync(config.accountsProtoPath!, {
      keepCase: false, defaults: true, enums: String, longs: String, oneofs: true,
    }));
    let service: unknown = definition;
    for (const part of config.accountsService.split('.')) service = (service as Record<string, unknown>)?.[part];
    const constructor = service as ServiceClientConstructor | undefined;
    if (!constructor?.service) throw new Error('El contrato de cuentas no contiene el servicio configurado.');
    this.methods = constructor.service;
    for (const method of ['Register', 'Authenticate', 'GetAccount']) {
      if (!this.methods[method] || this.methods[method].requestStream || this.methods[method].responseStream) {
        throw new Error('El contrato de cuentas no contiene las operaciones unarias requeridas.');
      }
    }
    const channelCredentials = config.accountsCaPath
      ? credentials.createSsl(readFileSync(config.accountsCaPath)) : credentials.createInsecure();
    this.client = new Client(config.accountsTarget!, channelCredentials);
  }

  register(input: Credentials, context: CallContext): Promise<Account> {
    return this.call('Register', input, context);
  }
  authenticate(input: Credentials, context: CallContext): Promise<Account> {
    return this.call('Authenticate', input, context);
  }
  getAccount(identity: IdentityContext, context: CallContext): Promise<Account> {
    return this.call('GetAccount', { accountId: identity.subjectId }, context, identity);
  }
  close(): void { this.client.close(); }

  private call(method: string, input: object, context: CallContext, identity?: IdentityContext): Promise<Account> {
    if (context.deadline <= Date.now()) return Promise.reject(new PublicError('TIMEOUT'));
    const metadata = new Metadata();
    metadata.set('x-internal-token', this.config.accountsToken!);
    metadata.set('x-correlation-id', context.correlationId);
    if (identity) metadata.set('x-scamradar-identity', JSON.stringify(identity));
    const operation = this.methods[method];
    return new Promise((resolve, reject) => {
      this.client.makeUnaryRequest(operation.path, operation.requestSerialize, operation.responseDeserialize,
        input, metadata, { deadline: new Date(Math.min(context.deadline, Date.now() + 3000)) },
        (error: ServiceError | null, result: unknown) => {
          if (error) return reject(mapGrpcError(error.code, method));
          try { resolve(readAccount(result)); }
          catch (failure) { reject(failure); }
        });
    });
  }
}
