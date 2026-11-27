import { PublicError } from '../security/errors';
import type { Report, ReportReview, ReportStatus } from './workflow-types';
import { isIP } from 'node:net';

interface RawReport { id: string; domain: string; description: string; declaredSeller: string; status: string;
  version: number; createdAt: string; reviews: RawReview[] }
interface RawReview { decision: string; reason: string; reviewedAt: string }
const statuses = ['PENDING', 'VALIDATED', 'DISCARDED'];
function date(value: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new PublicError('SERVICE_UNAVAILABLE');
  return new Date(value).toISOString();
}
export function mapReport(value: unknown): Report {
  const raw = value as RawReport;
  if (!raw || typeof raw.id !== 'string' || !raw.id || raw.id.length > 128 ||
    typeof raw.domain !== 'string' || !isDomain(raw.domain) || typeof raw.description !== 'string' ||
    !raw.description.trim() || raw.description.length > 5000 ||
    raw.declaredSeller != null && (typeof raw.declaredSeller !== 'string' || raw.declaredSeller.length > 200) ||
    !statuses.includes(raw.status) || !Number.isInteger(raw.version) || raw.version < 1 ||
    !Array.isArray(raw.reviews) || raw.reviews.length > 1) throw new PublicError('SERVICE_UNAVAILABLE');
  const reviews = raw.reviews.map(mapReview);
  if (raw.status === 'PENDING' && reviews.length || raw.status !== 'PENDING' &&
    (!reviews.length || reviews[0].decision !== raw.status)) {
    throw new PublicError('SERVICE_UNAVAILABLE');
  }
  return { id: raw.id, domain: raw.domain, description: raw.description,
    declaredSeller: raw.declaredSeller || null, status: raw.status as ReportStatus,
    version: raw.version, createdAt: date(raw.createdAt), reviews };
}
function mapReview(raw: RawReview): ReportReview {
  if (!raw || !['VALIDATED', 'DISCARDED'].includes(raw.decision) || typeof raw.reason !== 'string' ||
    !raw.reason.trim() || raw.reason.length > 2000) {
    throw new PublicError('SERVICE_UNAVAILABLE');
  }
  return { decision: raw.decision as ReportReview['decision'], reason: raw.reason, reviewedAt: date(raw.reviewedAt) };
}
function isDomain(value: string): boolean {
  return value.length <= 253 && !isIP(value) && value === value.toLowerCase() && !value.endsWith('.') &&
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(value);
}
