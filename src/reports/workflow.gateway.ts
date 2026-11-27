import { join } from 'node:path';
import { isIP } from 'node:net';
import { GrpcConnection } from '../connections/grpc';
import type { GrpcEndpoint } from '../connections/config';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import { validatePage } from './pagination';
import { WorkflowCursor } from './workflow-cursor';
import { mapReport } from './workflow-mapping';
import type { Report, ReportConnection } from './workflow-types';

export interface CreateReportInput { domain: unknown; description: unknown; declaredSeller?: unknown }
export interface ReviewReportInput { reportId: unknown; decision: unknown; reason: unknown; expectedVersion: unknown }
export interface ReportsWorkflowGateway {
  get(id: unknown, context: RequestContext): Promise<Report>;
  create(input: unknown, context: RequestContext): Promise<Report>;
  pending(page: unknown, context: RequestContext): Promise<ReportConnection>;
  review(input: unknown, context: RequestContext): Promise<Report>;
  close?(): void;
}
export class UnavailableReportsWorkflowGateway implements ReportsWorkflowGateway {
  async get(): Promise<Report> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async create(): Promise<Report> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async pending(): Promise<ReportConnection> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async review(): Promise<Report> { throw new PublicError('SERVICE_UNAVAILABLE'); }
}
export class GrpcReportsWorkflowGateway implements ReportsWorkflowGateway {
  private readonly connection: GrpcConnection;
  private readonly normalizer: GrpcConnection;
  private readonly cursors: WorkflowCursor;
  constructor(endpoint: GrpcEndpoint, secret: string) {
    this.connection = new GrpcConnection(endpoint, join(process.cwd(), 'contracts/grpc/report_workflow.proto'),
      'scamradar.reports.v1', 'ReportWorkflow');
    this.normalizer = new GrpcConnection(endpoint, join(process.cwd(), 'contracts/grpc/reports.proto'), 'reports', 'Reports');
    this.cursors = new WorkflowCursor(secret);
  }
  async get(id: unknown, context: RequestContext): Promise<Report> {
    this.requireIdentity(context);
    if (typeof id !== 'string' || !id || id.length > 128) throw new PublicError('BAD_USER_INPUT');
    const result = mapReport(await this.connection.call('GetReport', { id }, context));
    if (result.id !== id) throw new PublicError('SERVICE_UNAVAILABLE');
    return result;
  }
  async create(value: unknown, context: RequestContext): Promise<Report> {
    this.requireIdentity(context);
    const input = this.createInput(value);
    const domain = await this.normalize(input.domain, context);
    const result = mapReport(await this.connection.call('CreateReport', { ...input, domain }, context));
    if (result.domain !== domain) throw new PublicError('SERVICE_UNAVAILABLE');
    return result;
  }
  async pending(page: unknown, context: RequestContext): Promise<ReportConnection> {
    this.requireAdmin(context);
    const pagination = validatePage(page);
    const offset = this.cursors.decode(pagination.after, context.identity!.subjectId);
    const response = await this.connection.call('ListPendingReports',
      { pageSize: pagination.first, pageToken: offset }, context) as { items: unknown[]; nextPageToken: string };
    if (!Array.isArray(response.items) || response.items.length > pagination.first || typeof response.nextPageToken !== 'string') {
      throw new PublicError('SERVICE_UNAVAILABLE');
    }
    const next = response.nextPageToken;
    if (next && (!/^\d+$/.test(next) || Number(next) <= offset || Number(next) > 2147483647)) {
      throw new PublicError('SERVICE_UNAVAILABLE');
    }
    const nodes = response.items.map(mapReport);
    if (nodes.some((item) => item.status !== 'PENDING')) throw new PublicError('SERVICE_UNAVAILABLE');
    return { nodes, pageInfo: { hasNextPage: Boolean(next),
      endCursor: next ? this.cursors.encode(Number(next), context.identity!.subjectId) : null } };
  }
  async review(value: unknown, context: RequestContext): Promise<Report> {
    this.requireAdmin(context);
    const input = this.reviewInput(value);
    const result = mapReport(await this.connection.call('ReviewReport', {
      reportId: input.reportId, decision: input.decision, reason: input.reason, expectedVersion: input.expectedVersion,
    }, context));
    if (result.id !== input.reportId || result.status !== input.decision ||
      result.version !== input.expectedVersion + 1) {
      throw new PublicError('SERVICE_UNAVAILABLE');
    }
    return result;
  }
  close(): void { this.connection.close(); this.normalizer.close(); }
  private async normalize(domain: string, context: RequestContext): Promise<string> {
    const result = await this.normalizer.call('NormalizeDomain', { domain }, context) as { normalizedDomain: string; isValid: boolean };
    const canonical = result.normalizedDomain;
    if (typeof result.isValid !== 'boolean' || !result.isValid || typeof canonical !== 'string' || canonical.length > 253 ||
      isIP(canonical) || canonical !== canonical.toLowerCase() || canonical.endsWith('.') ||
      !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(canonical)) {
      throw new PublicError('BAD_USER_INPUT');
    }
    return canonical;
  }
  private requireIdentity(context: RequestContext): void {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
  }
  private requireAdmin(context: RequestContext): void {
    this.requireIdentity(context);
    if (context.identity!.role !== 'ADMIN') throw new PublicError('FORBIDDEN');
  }
  private createInput(value: unknown): { domain: string; description: string; declaredSeller: string } {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PublicError('BAD_USER_INPUT');
    const input = value as CreateReportInput;
    if (Object.keys(input).some((key) => !['domain', 'description', 'declaredSeller'].includes(key))) {
      throw new PublicError('BAD_USER_INPUT');
    }
    if (typeof input.domain !== 'string' || !input.domain.trim() || input.domain.length > 253 ||
      typeof input.description !== 'string' || !input.description.trim() || input.description.length > 5000 ||
      input.declaredSeller != null && (typeof input.declaredSeller !== 'string' || !input.declaredSeller.trim() || input.declaredSeller.length > 200)) {
      throw new PublicError('BAD_USER_INPUT');
    }
    return { domain: input.domain, description: input.description,
      declaredSeller: typeof input.declaredSeller === 'string' ? input.declaredSeller : '' };
  }
  private reviewInput(value: unknown): { reportId: string; decision: string; reason: string; expectedVersion: number } {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PublicError('BAD_USER_INPUT');
    const input = value as ReviewReportInput;
    if (Object.keys(input).some((key) => !['reportId', 'decision', 'reason', 'expectedVersion'].includes(key))) {
      throw new PublicError('BAD_USER_INPUT');
    }
    if (typeof input.reportId !== 'string' || !input.reportId || input.reportId.length > 128 ||
      !['VALIDATED', 'DISCARDED'].includes(String(input.decision)) || typeof input.reason !== 'string' ||
      !input.reason.trim() || input.reason.length > 2000 || !Number.isInteger(input.expectedVersion) ||
      Number(input.expectedVersion) < 1 || Number(input.expectedVersion) > 2147483647) throw new PublicError('BAD_USER_INPUT');
    return { reportId: input.reportId, decision: String(input.decision), reason: input.reason,
      expectedVersion: Number(input.expectedVersion) };
  }
}
