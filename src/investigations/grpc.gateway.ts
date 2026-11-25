import { join } from 'node:path';
import { GrpcConnection } from '../connections/grpc';
import type { GrpcEndpoint } from '../connections/config';
import type { RequestContext } from '../security/identity';
import { PublicError } from '../security/errors';
import { investigationId, mapInvestigation, type Investigation } from './validation';

export interface InvestigationReader {
  get(id: unknown, context: RequestContext): Promise<Investigation>;
  close?(): void;
}
export class UnavailableInvestigationReader implements InvestigationReader {
  async get(): Promise<Investigation> { throw new PublicError('SERVICE_UNAVAILABLE'); }
}
interface JobRecord {
  id: string; caseId: string; status: Investigation['status']; attemptCount: number; maxAttempts: number;
  createdAt: string; updatedAt: string; failureCode: string; requestPayloadJson: string; resultJson: string;
}
export class GrpcInvestigationReader implements InvestigationReader {
  private readonly connection: GrpcConnection;
  constructor(endpoint: GrpcEndpoint) {
    this.connection = new GrpcConnection(endpoint, join(process.cwd(), 'contracts/grpc/cases.proto'),
      'scamradar.cases.v1', 'Cases');
  }
  async get(id: unknown, context: RequestContext): Promise<Investigation> {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    const jobId = investigationId(id);
    const record = await this.connection.call('GetInvestigationJob', { jobId }, context) as JobRecord;
    try {
      if (record.id !== jobId || !Number.isInteger(record.attemptCount) || record.attemptCount < 0 ||
        !Number.isInteger(record.maxAttempts) || record.maxAttempts < 1 || record.attemptCount > record.maxAttempts ||
        (record.status !== 'PENDING' && record.attemptCount < 1) ||
        (record.status === 'PENDING' && record.attemptCount === record.maxAttempts) ||
        typeof record.requestPayloadJson !== 'string' || Buffer.byteLength(record.requestPayloadJson) > 65536 ||
        typeof record.resultJson !== 'string' || Buffer.byteLength(record.resultJson) > 65536) {
        throw new PublicError('SERVICE_UNAVAILABLE');
      }
      const payload = JSON.parse(record.requestPayloadJson);
      if (!payload || payload.kind !== 'investigation') throw new PublicError('NOT_FOUND');
      return mapInvestigation({ id: record.id, caseId: record.caseId, status: record.status,
        attempt: Math.max(1, record.attemptCount + Number(record.status === 'PENDING')),
        createdAt: record.createdAt, updatedAt: record.updatedAt, failureCode: record.failureCode || null,
        report: record.resultJson ? JSON.parse(record.resultJson) : null });
    } catch (error) {
      if (error instanceof PublicError) throw error;
      throw new PublicError('SERVICE_UNAVAILABLE');
    }
  }
  close(): void { this.connection.close(); }
}
