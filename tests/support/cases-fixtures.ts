import { jest } from '@jest/globals';
import type { CasesGateway } from '../../src/cases/cases.gateway';
import type { AnalysisView, CaseView } from '../../src/cases/types';

export const caseFixture: CaseView = { id: 'case-test', offerText: 'Oferta de prueba',
  declaredSeller: 'Vendedor declarado', offerUrl: null, domain: null, status: 'COMPLETED',
  createdAt: '2026-11-16T12:00:00Z', updatedAt: '2026-11-16T12:00:00Z' };
export const analysisFixture: AnalysisView = { id: 'analysis-test', caseId: caseFixture.id,
  score: 0, band: 'LOW', rulesVersion: 'v1.0', completedAt: '2026-11-16T12:00:00Z',
  thresholds: { mediumFrom: 40, highFrom: 70 }, activatedRules: [], evidence: [] };
export function fakeCases() {
  return {
    list: jest.fn<CasesGateway['list']>().mockResolvedValue({ nodes: [caseFixture], pageInfo: { endCursor: 'cursor-test', hasNextPage: false } }),
    create: jest.fn<CasesGateway['create']>().mockResolvedValue(caseFixture),
    get: jest.fn<CasesGateway['get']>().mockResolvedValue(caseFixture),
    analysis: jest.fn<CasesGateway['analysis']>().mockResolvedValue(analysisFixture),
    close: jest.fn<() => void>(),
  };
}
