import type { TrackingGateway } from './tracking/gateway';
import { TrackingOperations } from './tracking/operations';
import { ReportsOperations } from './reports/workflow.operations';
import type { ReportsWorkflowGateway } from './reports/workflow.gateway';
import { ServiceOperations, type ServiceGateways } from './services/operations';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { expressMiddleware } from '@as-integrations/express5';
import { AppModule } from './app.module';
import type { AppConfig } from './config';
import { ACCOUNTS_GATEWAY, type AccountsGateway } from './accounts/accounts.gateway';
import { AuthService } from './auth/auth.service';
import { CASES_GATEWAY, type CasesGateway } from './cases/cases.gateway';
import { CasesService } from './cases/cases.service';
import { AccessGuard } from './security/access.guard';
import { RequestLimiter } from './security/request-limiter';
import { formatPublicError } from './security/errors';
import type { RequestContext } from './security/identity';
import { createSchema } from './graphql/schema';
import { inputLimits } from './graphql/input-limits';
import { errorPlugin } from './graphql/error-plugin';
import { transportError, transportMiddleware, type InternalRequest } from './http/transport';

export async function createApplication(config: AppConfig, gateway?: AccountsGateway, cases?: CasesGateway, services?: ServiceGateways,
  tracking?: TrackingGateway, reportsWorkflow?: ReportsWorkflowGateway) {
  const app = await NestFactory.create(AppModule.configure(config, gateway, cases, services, tracking, reportsWorkflow), {
    bodyParser: false, logger: false, abortOnError: false,
  });
  const server = new ApolloServer<RequestContext>({
    schema: createSchema(app.get(AuthService), app.get(AccessGuard), app.get(CasesService), app.get(ServiceOperations),
      app.get(TrackingOperations), app.get(ReportsOperations)),
    introspection: !config.production, includeStacktraceInErrorResponses: false,
    allowBatchedHttpRequests: false, validationRules: [inputLimits], formatError: formatPublicError,
    plugins: [ApolloServerPluginLandingPageDisabled(), errorPlugin],
  });
  await server.start();
  app.use('/graphql', ...transportMiddleware(config, app.get(RequestLimiter)), expressMiddleware(server, {
    context: async ({ req }) => {
      const request = req as InternalRequest;
      return { correlationId: request.correlationId, deadline: request.deadline,
        ip: request.socket.remoteAddress ?? 'unknown', authorization: request.headers.authorization };
    },
  }));
  app.use(transportError);
  await app.init();
  return { app, server, async close() {
    await server.stop();
    app.get<AccountsGateway>(ACCOUNTS_GATEWAY).close?.();
    app.get<CasesGateway>(CASES_GATEWAY).close?.();
    app.get(ServiceOperations).close();
    await app.get(TrackingOperations).close();
    app.get(ReportsOperations).close();
    await app.close();
  } };
}
