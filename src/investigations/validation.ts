import { PublicError } from '../security/errors';

export interface InvestigationInput { id: string; idempotencyKey: string }
export function investigationId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new PublicError('BAD_USER_INPUT');
  return value;
}
export function investigationInput(value: unknown, retry: boolean): InvestigationInput {
  const input = value as Record<string, unknown> | null;
  const field = retry ? 'investigationId' : 'caseId';
  if (!input || typeof input !== 'object' || Object.keys(input).some((key) => ![field, 'idempotencyKey'].includes(key)) ||
    typeof input[field] !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input[field]) ||
    typeof input.idempotencyKey !== 'string' || !input.idempotencyKey.trim() || input.idempotencyKey.length > 128) {
    throw new PublicError('BAD_USER_INPUT');
  }
  return { id: input[field], idempotencyKey: input.idempotencyKey };
}
export interface Investigation {
  id: string; caseId: string; status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  attempt: number; createdAt: string; updatedAt: string; failureCode: string | null;
  report: null | { summary: string; evidence: { source: string; evidenceId: string; description: string }[];
    contradictions: string[]; missingInformation: string[]; recommendedChecks: string[] };
}
export function mapInvestigation(value: unknown): Investigation {
  const item = value as Investigation | null;
  const text = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  const id = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
  const timestamp = (v: unknown): v is string => typeof v === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(v) && Number.isFinite(Date.parse(v));
  if (!item || !id(item.id) || !id(item.caseId) || !['PENDING', 'RUNNING', 'COMPLETED', 'FAILED'].includes(item.status) ||
    !Number.isInteger(item.attempt) || item.attempt < 1 || !timestamp(item.createdAt) || !timestamp(item.updatedAt) ||
    Date.parse(item.updatedAt) < Date.parse(item.createdAt) ||
    (item.status === 'FAILED' ? !['PROVIDER_UNAVAILABLE', 'TIME_LIMIT_EXCEEDED', 'TOOL_UNAVAILABLE', 'INTERNAL_ERROR'].includes(item.failureCode!)
      : item.failureCode != null) || (item.status === 'COMPLETED' ? !item.report : item.report != null)) {
    throw new PublicError('SERVICE_UNAVAILABLE');
  }
  let report: Investigation['report'] = null;
  if (item.report) {
    const source = item.report;
    if (!text(source.summary) || source.summary.length > 2000 || !Array.isArray(source.evidence) || source.evidence.length > 30 ||
      source.evidence.some((e) => !e || !['analysis', 'reports'].includes(e.source) || !text(e.evidenceId, 128) || !text(e.description)) ||
      [source.contradictions, source.missingInformation, source.recommendedChecks].some((entries) =>
        !Array.isArray(entries) || entries.length > 20 || entries.some((entry) => !text(entry)))) {
      throw new PublicError('SERVICE_UNAVAILABLE');
    }
    report = { summary: source.summary, evidence: source.evidence.map((e) => ({ source: e.source, evidenceId: e.evidenceId, description: e.description })),
      contradictions: [...source.contradictions], missingInformation: [...source.missingInformation], recommendedChecks: [...source.recommendedChecks] };
  }
  return { id: item.id, caseId: item.caseId, status: item.status, attempt: item.attempt,
    createdAt: item.createdAt, updatedAt: item.updatedAt, failureCode: item.failureCode ?? null, report };
}
