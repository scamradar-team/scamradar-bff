import { afterEach, expect, test } from '@jest/globals';
import { status } from '@grpc/grpc-js';
import { GrpcReportsGateway } from '../../src/reports/reports.gateway';
import { startReportsDouble } from '../support/reports-double';
import { privateContext } from '../support/services-fixtures';

const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).reverse().forEach((close) => close()));
async function setup(handlers = {}) {
  const server = await startReportsDouble(handlers); closers.push(server.close);
  const gateway = new GrpcReportsGateway({ target: server.target, token: 'token-ficticio' }, 'secreto-ficticio');
  closers.push(() => gateway.close()); return { gateway, server, context: privateContext() };
}
test('consulta antecedentes conservando PENDING sin filtrar texto privado', async () => {
  const { gateway, server, context } = await setup();
  const result = await gateway.list('example.test', null, context);
  expect(result.nodes[0]).toEqual({ id: 'report-test', domain: 'example.test', status: 'PENDING', createdAt: '2026-11-19T12:00:00.000Z', reviewedAt: null });
  expect(JSON.stringify(result)).not.toContain('dato privado');
  expect(server.calls[1].request).toMatchObject({ domain: 'example.test', pageSize: 20, pageToken: 0 });
  expect(JSON.parse(String(server.calls[1].metadata.get('x-scamradar-identity')[0]))).toEqual(context.identity);
});
test('pagina en origen con cursor firmado y rechaza uso por otra cuenta', async () => {
  const { gateway, server, context } = await setup({ ListReportHistory: (_call: any, callback: any) => callback(null, { items: [], nextPageToken: String(_call.request.pageToken + 20) }) });
  const result = await gateway.list('example.test', { first: 20 }, context);
  expect(result.pageInfo.hasNextPage).toBe(true);
  await gateway.list('example.test', { after: result.pageInfo.endCursor }, context);
  expect(server.calls[3].request.pageToken).toBe(20);
  await expect(gateway.list('example.test', { after: result.pageInfo.endCursor }, { ...context,
    identity: { ...context.identity!, subjectId: 'other' } })).rejects.toHaveProperty('extensions.code', 'BAD_USER_INPUT');
});
test('sin sesión, entrada inválida o deadline vencido no consulta datos', async () => {
  const { gateway, context } = await setup();
  await expect(gateway.list('example.test', {}, { ...context, identity: undefined })).rejects.toHaveProperty('extensions.code', 'UNAUTHENTICATED');
  await expect(gateway.list('', {}, context)).rejects.toHaveProperty('extensions.code', 'BAD_USER_INPUT');
  await expect(gateway.list('example.test', {}, { ...context, deadline: 0 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
});
test.each([[status.INVALID_ARGUMENT, 'BAD_USER_INPUT'], [status.NOT_FOUND, 'NOT_FOUND'], [status.PERMISSION_DENIED, 'INTERNAL_ERROR'],
  [status.ABORTED, 'CONFLICT'], [status.ALREADY_EXISTS, 'CONFLICT'], [status.UNAVAILABLE, 'SERVICE_UNAVAILABLE'],
  [status.UNIMPLEMENTED, 'SERVICE_UNAVAILABLE'], [status.UNAUTHENTICATED, 'UNAUTHENTICATED'], [status.DEADLINE_EXCEEDED, 'TIMEOUT']])
  ('sanea el código gRPC %s', async (code, expected) => {
    const { gateway, context } = await setup({ NormalizeDomain: (_call: any, callback: any) => callback({ code, details: 'secreto' }) });
    await expect(gateway.list('example.test', {}, context)).rejects.toHaveProperty('extensions.code', expected);
  });
test.each([{ items: [{ reportId: 'r', normalizedDomain: 'other.test' }] }, { items: [], nextPageToken: 'bad' },
  { items: [{ reportId: 'r', normalizedDomain: 'example.test', createdAt: '2026-11-19', reviewStatus: 'UNKNOWN' }] }])
  ('rechaza respuestas incompatibles sin inventar campos', async (response) => {
    const { gateway, context } = await setup({ ListReportHistory: (_call: any, callback: any) => callback(null, response) });
    await expect(gateway.list('example.test', {}, context)).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
  });
test('normalización inválida y timeout real del servicio', async () => {
  const one = await setup({ NormalizeDomain: (_call: any, callback: any) => callback(null, { isValid: false }) });
  await expect(one.gateway.list('bad', {}, one.context)).rejects.toHaveProperty('extensions.code', 'BAD_USER_INPUT');
  const two = await setup({ NormalizeDomain: () => {} });
  await expect(two.gateway.list('example.test', {}, { ...two.context, deadline: Date.now()+30 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
});
