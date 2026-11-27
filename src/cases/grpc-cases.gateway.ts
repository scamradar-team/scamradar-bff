import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, credentials, loadPackageDefinition, Metadata, status,
  type ServiceDefinition, type ServiceClientConstructor, type ServiceError } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import type { AppConfig } from '../config';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import type { CasesGateway } from './cases.gateway';
import type { CreateCaseInput, CasePage } from './types';
import { mapAnalysis, mapCase } from './mapping';
import { mapCaseConnection } from './history';

export class GrpcCasesGateway implements CasesGateway {
  private readonly client: Client;
  private readonly methods: ServiceDefinition;
  constructor(private readonly config: AppConfig) {
    const loaded = loadPackageDefinition(loadSync(join(process.cwd(), 'contracts/grpc/cases.proto'), {
      keepCase: false, enums: String, defaults: true, oneofs: true,
    }));
    const service = (loaded.scamradar as any).cases.v1.Cases as ServiceClientConstructor;
    this.methods = service.service;
    const transport = config.accountsCaPath ? credentials.createSsl(readFileSync(config.accountsCaPath)) : credentials.createInsecure();
    this.client = new Client(config.accountsTarget!, transport);
  }
  async create(input: CreateCaseInput, context: RequestContext) {
    return mapCase(await this.call('CreateCase', input, context));
  }
  async list(page: CasePage, context: RequestContext) {
    return mapCaseConnection(await this.call('ListCases', { page }, context), page.first);
  }
  async get(id: string, context: RequestContext) {
    const result = mapCase(await this.call('GetCase', { caseId: id }, context));
    if (result.id !== id) throw new PublicError('SERVICE_UNAVAILABLE');
    return result;
  }
  async analysis(caseId: string, context: RequestContext) {
    const result = await this.call('GetAnalysis', { caseId }, context) as { found: boolean; analysis?: unknown };
    return result.found ? mapAnalysis(result.analysis, caseId) : null;
  }
  close(): void { this.client.close(); }

  private call(method: string, input: object, context: RequestContext): Promise<unknown> {
    if (!context.identity) return Promise.reject(new PublicError('UNAUTHENTICATED'));
    if (context.deadline <= Date.now()) return Promise.reject(new PublicError('TIMEOUT'));
    const metadata = new Metadata();
    metadata.set('x-internal-token', this.config.accountsToken!);
    metadata.set('x-correlation-id', context.correlationId);
    metadata.set('x-scamradar-identity', JSON.stringify(context.identity));
    const operation = this.methods[method];
    return new Promise((resolve, reject) => {
      this.client.makeUnaryRequest(operation.path, operation.requestSerialize, operation.responseDeserialize,
        input, metadata, { deadline: new Date(Math.min(context.deadline, Date.now() + 3000)) },
        (error: ServiceError | null, result: unknown) => {
          if (!error) { resolve(result); return; }
          const code = error.code === status.NOT_FOUND ? 'NOT_FOUND'
            : error.code === status.INVALID_ARGUMENT ? 'BAD_USER_INPUT'
            : error.code === status.DEADLINE_EXCEEDED ? 'TIMEOUT'
            : [status.UNAVAILABLE, status.UNIMPLEMENTED, status.CANCELLED].includes(error.code) ? 'SERVICE_UNAVAILABLE'
            : error.code === status.UNAUTHENTICATED ? 'UNAUTHENTICATED' : 'INTERNAL_ERROR';
          reject(new PublicError(code));
        });
    });
  }
}
