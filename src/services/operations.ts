import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config';
import type { RequestContext } from '../security/identity';
import { PublicError } from '../security/errors';
import { GrpcReportsGateway, UnavailableReportsGateway, type ReportsGateway } from '../reports/reports.gateway';
import { RestInvestigatorGateway, UnavailableInvestigatorGateway, type InvestigatorGateway } from '../investigations/rest.gateway';
import { investigationInput } from '../investigations/validation';

export const SERVICE_GATEWAYS = Symbol('SERVICE_GATEWAYS');
export interface ServiceGateways { reports: ReportsGateway; investigator: InvestigatorGateway }
export function createServiceGateways(config: AppConfig): ServiceGateways {
  return {
    reports: config.reports ? new GrpcReportsGateway(config.reports, config.jwtSecret) : new UnavailableReportsGateway(),
    investigator: config.investigator ? new RestInvestigatorGateway(config.investigator) : new UnavailableInvestigatorGateway(),
  };
}
@Injectable()
export class ServiceOperations {
  constructor(@Inject(SERVICE_GATEWAYS) private readonly gateways: ServiceGateways) {}
  execute(operation: string, args: { input?: unknown; domain?: unknown; page?: unknown }, context: RequestContext) {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    if (operation === 'domainReports') return this.gateways.reports.list(args.domain, args.page, context);
    if (operation === 'startInvestigation' || operation === 'retryInvestigation') {
      const retry = operation === 'retryInvestigation';
      return this.gateways.investigator.submit(investigationInput(args.input, retry), retry, context);
    }
    throw new PublicError('SERVICE_UNAVAILABLE');
  }
  close(): void { this.gateways.reports.close?.(); }
}
