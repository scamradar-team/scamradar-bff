import { createTrackingGateway, TRACKING_GATEWAY, type TrackingGateway } from './tracking/gateway';
import { TrackingOperations } from './tracking/operations';
import { ReportsOperations } from './reports/workflow.operations';
import { REPORTS_WORKFLOW_GATEWAY } from './reports/workflow.provider';
import { GrpcReportsWorkflowGateway, UnavailableReportsWorkflowGateway,
  type ReportsWorkflowGateway } from './reports/workflow.gateway';
import { createServiceGateways, SERVICE_GATEWAYS, ServiceOperations, type ServiceGateways } from './services/operations';
import { Module, type DynamicModule } from '@nestjs/common';
import { CONFIG, type AppConfig } from './config';
import { ACCOUNTS_GATEWAY, type AccountsGateway, UnavailableAccountsGateway } from './accounts/accounts.gateway';
import { GrpcAccountsGateway } from './accounts/grpc-accounts.gateway';
import { AuthService } from './auth/auth.service';
import { AccessGuard } from './security/access.guard';
import { RequestLimiter } from './security/request-limiter';
import { TokenService } from './security/token.service';
import { CASES_GATEWAY, type CasesGateway, UnavailableCasesGateway } from './cases/cases.gateway';
import { GrpcCasesGateway } from './cases/grpc-cases.gateway';
import { CasesService } from './cases/cases.service';

@Module({})
export class AppModule {
  static configure(config: AppConfig, accounts?: AccountsGateway, cases?: CasesGateway, services?: ServiceGateways,
    tracking?: TrackingGateway, reportsWorkflow?: ReportsWorkflowGateway): DynamicModule {
    return { module: AppModule, providers: [
      { provide: CONFIG, useValue: config },
      { provide: ACCOUNTS_GATEWAY, useFactory: () => accounts ?? (config.accountsProtoPath
        ? new GrpcAccountsGateway(config) : new UnavailableAccountsGateway()) },
      { provide: CASES_GATEWAY, useFactory: () => cases ?? (config.accountsTarget
        ? new GrpcCasesGateway(config) : new UnavailableCasesGateway()) },
      { provide: SERVICE_GATEWAYS, useFactory: () => services ?? createServiceGateways(config) },
      { provide: TRACKING_GATEWAY, useFactory: () => tracking ?? createTrackingGateway(config) },
      { provide: REPORTS_WORKFLOW_GATEWAY, useFactory: () => reportsWorkflow ?? (config.reports
        ? new GrpcReportsWorkflowGateway(config.reports, config.jwtSecret) : new UnavailableReportsWorkflowGateway()) },
      ReportsOperations,
      TrackingOperations, ServiceOperations, AuthService, AccessGuard, RequestLimiter, TokenService, CasesService,
    ] };
  }
}
