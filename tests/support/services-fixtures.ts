import { jest } from '@jest/globals';
import type { ServiceGateways } from '../../src/services/operations';
import type { Investigation } from '../../src/investigations/validation';
import { requestContext, user } from './auth-fixtures';

export const pendingInvestigation: Investigation = { id: 'job-test', caseId: 'case-test', status: 'PENDING', attempt: 1,
  createdAt: '2026-11-19T12:00:00Z', updatedAt: '2026-11-19T12:00:00Z', failureCode: null, report: null };
export function privateContext() {
  const context = requestContext();
  context.identity = { subjectId: user.id, role: 'USER', correlationId: context.correlationId, authVersion: 1 };
  return context;
}
export function fakeServices(): ServiceGateways {
  return {
    reports: { list: jest.fn<ServiceGateways['reports']['list']>().mockResolvedValue({ nodes: [], pageInfo: { endCursor: null, hasNextPage: false } }) },
    investigations: { get: jest.fn<ServiceGateways['investigations']['get']>().mockResolvedValue(pendingInvestigation) },
    investigator: { submit: jest.fn<ServiceGateways['investigator']['submit']>().mockResolvedValue(pendingInvestigation) },
  };
}
