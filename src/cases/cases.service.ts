import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '../security/identity';
import { PublicError } from '../security/errors';
import { CASES_GATEWAY, type CasesGateway } from './cases.gateway';
import { validateCaseId, validateCaseInput } from './validation';
import { validateCasePage } from './history';

@Injectable()
export class CasesService {
  constructor(@Inject(CASES_GATEWAY) private readonly gateway: CasesGateway) {}
  execute(operation: string, args: { input?: unknown; id?: unknown; caseId?: unknown; page?: unknown }, context: RequestContext) {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    if (operation === 'cases') return this.gateway.list(validateCasePage(args.page), context);
    if (operation === 'createCase') return this.gateway.create(validateCaseInput(args.input), context);
    if (operation === 'case') return this.gateway.get(validateCaseId(args.id), context);
    return this.gateway.analysis(validateCaseId(args.caseId), context);
  }
}
