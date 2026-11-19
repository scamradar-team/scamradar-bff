import { isIP } from 'node:net';
import { join } from 'node:path';
import { GrpcConnection } from '../connections/grpc';
import type { GrpcEndpoint } from '../connections/config';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import { ReportCursor, validatePage } from './pagination';

export interface DomainReport {
  id: string; domain: string; status: 'PENDING' | 'VALIDATED' | 'DISCARDED';
  createdAt: string; reviewedAt: string | null;
}
export interface DomainReports {
  nodes: DomainReport[]; pageInfo: { endCursor: string | null; hasNextPage: boolean };
}
export interface ReportsGateway {
  list(domain: unknown, page: unknown, context: RequestContext): Promise<DomainReports>;
  close?(): void;
}
export class UnavailableReportsGateway implements ReportsGateway {
  async list(): Promise<DomainReports> { throw new PublicError('SERVICE_UNAVAILABLE'); }
}
interface ReportRecord { reportId: string; normalizedDomain: string; reviewStatus: DomainReport['status']; createdAt: string }
export class GrpcReportsGateway implements ReportsGateway {
  private readonly connection: GrpcConnection;
  private readonly cursors: ReportCursor;
  constructor(endpoint: GrpcEndpoint, secret: string) {
    this.connection = new GrpcConnection(endpoint, join(process.cwd(), 'contracts/grpc/reports.proto'), 'reports', 'Reports');
    this.cursors = new ReportCursor(secret);
  }
  async list(domain: unknown, page: unknown, context: RequestContext): Promise<DomainReports> {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    if (typeof domain !== 'string' || !domain.trim() || domain.length > 253) throw new PublicError('BAD_USER_INPUT');
    const pagination = validatePage(page);
    const normalized = await this.connection.call('NormalizeDomain', { domain }, context) as { normalizedDomain: string; isValid: boolean };
    if (!normalized.isValid || !normalized.normalizedDomain) throw new PublicError('BAD_USER_INPUT');
    const canonical = normalized.normalizedDomain;
    if (isIP(canonical) || canonical !== canonical.toLowerCase() || canonical.endsWith('.') ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(canonical)) throw new PublicError('BAD_USER_INPUT');
    const offset = this.cursors.decode(pagination.after, context.identity.subjectId, canonical);
    const response = await this.connection.call('ListReportHistory',
      { domain: canonical, pageSize: pagination.first, pageToken: offset }, context) as { items: ReportRecord[]; nextPageToken: string };
    if (!Array.isArray(response.items) || response.items.length > pagination.first) throw new PublicError('SERVICE_UNAVAILABLE');
    const nodes = response.items.map((item): DomainReport => {
      if (!item.reportId || item.normalizedDomain !== canonical || !Number.isFinite(Date.parse(item.createdAt)) ||
        !['PENDING', 'VALIDATED', 'DISCARDED'].includes(item.reviewStatus)) throw new PublicError('SERVICE_UNAVAILABLE');
      return { id: item.reportId, domain: canonical, status: item.reviewStatus, createdAt: new Date(item.createdAt).toISOString(), reviewedAt: null };
    });
    const next = response.nextPageToken;
    if (next && (!/^\d+$/.test(next) || Number(next) <= offset || Number(next) > 2147483647)) {
      throw new PublicError('SERVICE_UNAVAILABLE');
    }
    return { nodes, pageInfo: { hasNextPage: Boolean(next),
      endCursor: next ? this.cursors.encode(Number(next), context.identity.subjectId, canonical) : null } };
  }
  close(): void { this.connection.close(); }
}
