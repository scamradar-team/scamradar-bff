import type { RequestContext } from '../security/identity';
import { PublicError } from '../security/errors';
import type { AnalysisView, CaseView, CreateCaseInput } from './types';

export const CASES_GATEWAY = Symbol('CASES_GATEWAY');
export interface CasesGateway {
  create(input: CreateCaseInput, context: RequestContext): Promise<CaseView>;
  get(id: string, context: RequestContext): Promise<CaseView>;
  analysis(caseId: string, context: RequestContext): Promise<AnalysisView | null>;
  close?(): void;
}
export class UnavailableCasesGateway implements CasesGateway {
  async create(): Promise<CaseView> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async get(): Promise<CaseView> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async analysis(): Promise<AnalysisView | null> { throw new PublicError('SERVICE_UNAVAILABLE'); }
}
