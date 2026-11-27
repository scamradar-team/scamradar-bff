import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config';
import type { RequestContext } from '../security/identity';
import { PublicError } from '../security/errors';
import { GrpcReportsGateway, UnavailableReportsGateway, type ReportsGateway } from '../reports/reports.gateway';
import { RestInvestigatorGateway, UnavailableInvestigatorGateway, type InvestigatorGateway } from '../investigations/rest.gateway';
import { investigationInput } from '../investigations/validation';
import { GrpcInvestigationReader, UnavailableInvestigationReader,
  type InvestigationReader } from '../investigations/grpc.gateway';
import { AmqpTrackingGateway } from '../tracking/amqp-tracking.gateway';
import { isTrackingField, UnavailableTrackingGateway, type TrackingGateway } from '../tracking/types';

export const SERVICE_GATEWAYS = Symbol('SERVICE_GATEWAYS');
export interface ServiceGateways {
  reports: ReportsGateway; investigator: InvestigatorGateway; investigations: InvestigationReader;
  tracking?: TrackingGateway;
}
export function createServiceGateways(config: AppConfig): ServiceGateways {
  return {
    reports: config.reports ? new GrpcReportsGateway(config.reports, config.jwtSecret) : new UnavailableReportsGateway(),
    investigator: config.investigator ? new RestInvestigatorGateway(config.investigator) : new UnavailableInvestigatorGateway(),
    investigations: config.accountsTarget && config.accountsToken
      ? new GrpcInvestigationReader({ target: config.accountsTarget, token: config.accountsToken, caPath: config.accountsCaPath })
      : new UnavailableInvestigationReader(),
    tracking: config.tracking ? new AmqpTrackingGateway(config.tracking) : new UnavailableTrackingGateway(),
  };
}
@Injectable()
export class ServiceOperations {
  constructor(@Inject(SERVICE_GATEWAYS) private readonly gateways: ServiceGateways) {}
  execute(operation: string, args: { input?: unknown; id?: unknown; domain?: unknown; page?: unknown; unreadOnly?: unknown },
    context: RequestContext) {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    if (isTrackingField(operation)) {
      return (this.gateways.tracking ?? new UnavailableTrackingGateway()).execute(operation, args, context);
    }
    if (operation === 'domainReports') return this.gateways.reports.list(args.domain, args.page, context);
    if (operation === 'investigation') return this.gateways.investigations.get(args.id, context);
    if (operation === 'startInvestigation' || operation === 'retryInvestigation') {
      const retry = operation === 'retryInvestigation';
      return this.gateways.investigator.submit(investigationInput(args.input, retry), retry, context);
    }
    throw new PublicError('SERVICE_UNAVAILABLE');
  }
  async close(): Promise<void> {
    this.gateways.reports.close?.(); this.gateways.investigations.close?.();
    await this.gateways.tracking?.close?.();
  }
}
