import { Inject, Injectable } from '@nestjs/common';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import { REPORTS_WORKFLOW_GATEWAY, type ReportsWorkflowGateway } from './workflow.provider';

@Injectable()
export class ReportsOperations {
  constructor(@Inject(REPORTS_WORKFLOW_GATEWAY) private readonly gateway: ReportsWorkflowGateway) {}
  execute(operation: string, args: { input?: unknown; id?: unknown; page?: unknown }, context: RequestContext) {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    if (operation === 'report') return this.gateway.get(args.id, context);
    if (operation === 'createReport') return this.gateway.create(args.input, context);
    if (operation === 'pendingReports') return this.gateway.pending(args.page, context);
    if (operation === 'reviewReport') return this.gateway.review(args.input, context);
    throw new PublicError('SERVICE_UNAVAILABLE');
  }
  close(): void { this.gateway.close?.(); }
}
