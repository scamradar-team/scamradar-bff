import { TRACKING_OPERATIONS, type TrackingOperations } from '../tracking/operations';
import type { ReportsOperations } from '../reports/workflow.operations';
import type { ServiceOperations } from '../services/operations';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema } from 'graphql';
import type { AuthService } from '../auth/auth.service';
import type { AccessGuard, AccessLevel } from '../security/access.guard';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import type { CasesService } from '../cases/cases.service';

export function createSchema(auth: AuthService, guard: AccessGuard, cases: CasesService, services: ServiceOperations,
  tracking?: TrackingOperations, reports?: ReportsOperations) {
  const directory = join(process.cwd(), 'contracts/schema');
  const source = readdirSync(directory).filter((file) => file.endsWith('.graphql')).sort()
    .map((file) => readFileSync(join(directory, file), 'utf8')).join('\n');
  const schema = buildSchema(source);
  for (const root of [schema.getQueryType()!, schema.getMutationType()!]) {
    for (const field of Object.values(root.getFields())) {
      const level = field.astNode?.directives?.find((directive) => directive.name.value === 'access')
        ?.arguments?.find((argument) => argument.name.value === 'level')?.value;
      if (level?.kind !== 'EnumValue' || !['PUBLIC', 'AUTHENTICATED', 'ADMIN'].includes(level.value)) {
        throw new Error('Cada operación requiere una política de entrada válida.');
      }
      field.resolve = async (_source, args: { input?: unknown }, context: RequestContext) => {
        await guard.authorize(level.value as AccessLevel, context);
        if (field.name === 'login' || field.name === 'register') {
          return auth.access(args.input, field.name === 'register', context);
        }
        if (field.name === 'me') return auth.currentAccount(context);
        if (['cases', 'createCase', 'case', 'analysis'].includes(field.name)) return cases.execute(field.name, args, context);
        if (['domainReports', 'startInvestigation', 'retryInvestigation', 'investigation'].includes(field.name)) {
          return services.execute(field.name, args, context);
        }
        if (TRACKING_OPERATIONS.has(field.name) && tracking) return tracking.execute(field.name, args, context);
        if (['report', 'pendingReports', 'createReport', 'reviewReport'].includes(field.name) && reports) {
          return reports.execute(field.name, args, context);
        }
        throw new PublicError('SERVICE_UNAVAILABLE');
      };
    }
  }
  return schema;
}
