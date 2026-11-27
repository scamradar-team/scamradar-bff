export interface CreateCaseInput { offerText: string; declaredSeller: string; offerUrl?: string | null }
export interface CaseView {
  id: string; offerText: string; declaredSeller: string; offerUrl: string | null;
  domain: string | null; status: 'PENDING' | 'ANALYZING' | 'COMPLETED' | 'FAILED';
  createdAt: string; updatedAt: string;
}
export interface CasePage { first: number; after?: string }
export interface CaseConnection {
  nodes: CaseView[];
  pageInfo: { endCursor: string | null; hasNextPage: boolean };
}
export interface EvidenceView { id: string; ruleId: string; description: string; excerpt: string }
export interface RuleView { id: string; version: string; description: string; weight: number; evidenceIds: string[] }
export interface AnalysisView {
  id: string; caseId: string; score: number; band: 'LOW' | 'MEDIUM' | 'HIGH';
  rulesVersion: string; completedAt: string;
  thresholds: { mediumFrom: number; highFrom: number };
  activatedRules: RuleView[]; evidence: EvidenceView[];
}
