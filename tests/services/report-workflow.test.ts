import { afterEach, expect, jest, test } from '@jest/globals';
import { status } from '@grpc/grpc-js';
import { GrpcReportsWorkflowGateway } from '../../src/reports/workflow.gateway';
import { ReportsOperations } from '../../src/reports/workflow.operations';
import { startWorkflowReportsDouble } from '../support/workflow-reports-double';
import { privateContext } from '../support/services-fixtures';

const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).reverse().forEach((close) => close()));
async function setup(handlers = {}) {
  const server = await startWorkflowReportsDouble(handlers); closers.push(server.close);
  const gateway = new GrpcReportsWorkflowGateway({ target: server.target, token: 'token-ficticio' }, 'secreto-ficticio');
  closers.push(() => gateway.close()); return { gateway, server, context: privateContext() };
}
test('crea reporte normalizando dominio y propaga identidad autenticada', async () => {
  const { gateway, server, context } = await setup();
  const result = await gateway.create({ domain: 'EXAMPLE.TEST', description: 'Descripción privada' }, context);
  expect(result).toMatchObject({ id: 'report-1', domain: 'example.test', status: 'PENDING', version: 1 });
  expect(server.calls.map((call) => call.method)).toEqual(['NormalizeDomain', 'CreateReport']);
  expect(server.calls[1].request).toMatchObject({ domain: 'example.test', description: 'Descripción privada' });
  expect(JSON.parse(String(server.calls[1].metadata.get('x-scamradar-identity')[0]))).toEqual(context.identity);
});
test('lee reporte privado y revisa con versionado esperado', async () => {
  const { gateway, server, context } = await setup();
  expect((await gateway.get('report-1', context)).id).toBe('report-1');
  const reviewed = await gateway.review({ reportId: 'report-1', decision: 'VALIDATED', reason: 'Verificado', expectedVersion: 1 },
    { ...context, identity: { ...context.identity!, role: 'ADMIN' } });
  expect(reviewed).toMatchObject({ status: 'VALIDATED', version: 2, reviews: [{ decision: 'VALIDATED' }] });
  expect(server.calls[1].request).toMatchObject({ expectedVersion: 1, decision: 'VALIDATED' });
});
test('lista pendientes con cursor separado y exige rol administrador', async () => {
  const { gateway, context } = await setup({ ListPendingReports: (call: any, callback: any) => callback(null,
    { items: [{ id: 'report-1', domain: 'example.test', description: 'D', status: 'PENDING', version: 1,
      createdAt: '2026-11-20T10:00:00Z', reviews: [] }], nextPageToken: String(call.request.pageToken + 20) }) });
  const admin = { ...context, identity: { ...context.identity!, role: 'ADMIN' as const } };
  const page = await gateway.pending({ first: 20 }, admin);
  expect(page.pageInfo.hasNextPage).toBe(true);
  await gateway.pending({ after: page.pageInfo.endCursor }, admin);
  await expect(gateway.pending({}, context)).rejects.toHaveProperty('extensions.code', 'FORBIDDEN');
  await expect(gateway.pending({ after: page.pageInfo.endCursor }, { ...admin,
    identity: { ...admin.identity!, subjectId: 'otro' } })).rejects.toHaveProperty('extensions.code', 'BAD_USER_INPUT');
});
test.each([
  [{ domain: 'example.test', description: 'válido', extra: true }],
  [{ domain: 'example.test', description: 'válido', declaredSeller: 'x'.repeat(201) }],
  [null], [[]],
])('rechaza entrada de alta inválida %j', async (input) => {
  const { gateway, context } = await setup();
  await expect(gateway.create(input, context)).rejects.toHaveProperty('extensions.code', 'BAD_USER_INPUT');
});
test.each([
  [{ reportId: 'r', decision: 'VALIDATED', reason: 'ok', expectedVersion: 1, extra: true }],
  [{ reportId: 'r', decision: 'PENDING', reason: 'ok', expectedVersion: 1 }],
  [{ reportId: 'r', decision: 'VALIDATED', reason: 'ok', expectedVersion: 2147483648 }],
  [[]],
])('rechaza entrada de revisión inválida %j', async (input) => {
  const { gateway, context } = await setup();
  const admin = { ...context, identity: { ...context.identity!, role: 'ADMIN' as const } };
  await expect(gateway.review(input, admin)).rejects.toHaveProperty('extensions.code', 'BAD_USER_INPUT');
});
test.each([
  ['GetReport', status.PERMISSION_DENIED, 'NOT_FOUND'], ['ReviewReport', status.FAILED_PRECONDITION, 'CONFLICT'],
  ['CreateReport', status.UNAVAILABLE, 'SERVICE_UNAVAILABLE'], ['ReviewReport', status.DEADLINE_EXCEEDED, 'TIMEOUT'],
])('traduce error %s sin exponer detalles', async (method, code, expected) => {
  const { gateway, context } = await setup({ [method]: (_call: any, callback: any) => callback({ code, details: 'secreto interno' }) });
  const operation = method === 'GetReport' ? gateway.get('r', context)
    : method === 'ReviewReport' ? gateway.review({ reportId: 'r', decision: 'VALIDATED', reason: 'ok', expectedVersion: 1 },
      { ...context, identity: { ...context.identity!, role: 'ADMIN' } })
    : gateway.create({ domain: 'example.test', description: 'ok' }, context);
  await expect(operation).rejects.toHaveProperty('extensions.code', expected);
});
test('falla con timeout vencido y validación de respuesta incongruente', async () => {
  const timed = await setup();
  await expect(timed.gateway.get('r', { ...timed.context, deadline: 0 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
  const malformed = await setup({ GetReport: (_call: any, callback: any) => callback(null,
    { id: 'otro', domain: 'example.test', description: 'x', status: 'PENDING', version: 1,
      createdAt: 'fecha', reviews: [] }) });
  await expect(malformed.gateway.get('report-1', malformed.context)).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
});
test('ReportsOperations enruta el nombre y argumentos del esquema', async () => {
  const gateway = { get: jest.fn(), create: jest.fn(), pending: jest.fn(), review: jest.fn() } as any;
  const operations = new ReportsOperations(gateway); const context = privateContext();
  operations.execute('report', { id: 'r' }, context);
  operations.execute('createReport', { input: {} }, context);
  operations.execute('pendingReports', { page: {} }, context);
  operations.execute('reviewReport', { input: {} }, context);
  expect(gateway.get).toHaveBeenCalledWith('r', context);
  expect(gateway.create).toHaveBeenCalledWith({}, context);
  expect(gateway.pending).toHaveBeenCalledWith({}, context);
  expect(gateway.review).toHaveBeenCalledWith({}, context);
});
