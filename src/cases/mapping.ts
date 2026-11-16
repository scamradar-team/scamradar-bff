import { PublicError } from '../security/errors';
import type { AnalysisView, CaseView } from './types';

export function mapCase(value: unknown): CaseView {
  const item = value as CaseView | null;
  if (!item || !item.id || !['PENDING', 'ANALYZING', 'COMPLETED', 'FAILED'].includes(item.status) ||
    !item.createdAt || !item.updatedAt) throw new PublicError('SERVICE_UNAVAILABLE');
  return { id: item.id, offerText: item.offerText, declaredSeller: item.declaredSeller,
    offerUrl: item.offerUrl || null, domain: item.domain || null, status: item.status,
    createdAt: item.createdAt, updatedAt: item.updatedAt };
}
export function mapAnalysis(value: unknown, caseId: string): AnalysisView {
  const item = value as AnalysisView | null;
  if (!item || !item.id || item.caseId !== caseId || !Number.isInteger(item.score) || item.score < 0 || item.score > 100 ||
    !['LOW', 'MEDIUM', 'HIGH'].includes(item.band) || !item.rulesVersion || !item.completedAt ||
    !item.thresholds || !Array.isArray(item.activatedRules) || !Array.isArray(item.evidence)) {
    throw new PublicError('SERVICE_UNAVAILABLE');
  }
  return { id: item.id, caseId: item.caseId, score: item.score, band: item.band,
    rulesVersion: item.rulesVersion, completedAt: item.completedAt,
    thresholds: { mediumFrom: item.thresholds.mediumFrom, highFrom: item.thresholds.highFrom },
    activatedRules: item.activatedRules.map((rule) => ({ id: rule.id, version: rule.version,
      description: rule.description, weight: rule.weight, evidenceIds: [...rule.evidenceIds] })),
    evidence: item.evidence.map((entry) => ({ id: entry.id, ruleId: entry.ruleId,
      description: entry.description, excerpt: entry.excerpt })),
  };
}
