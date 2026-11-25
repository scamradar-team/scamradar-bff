import { afterEach, expect, test } from '@jest/globals';
import { status } from '@grpc/grpc-js';
import { GrpcInvestigationReader } from '../../src/investigations/grpc.gateway';
import { pendingJob, startInvestigationDouble } from '../support/investigations-double';
import { privateContext } from '../support/services-fixtures';

const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).reverse().forEach((close) => close()));
async function setup(response: unknown = pendingJob, error?: number) {
  const server = await startInvestigationDouble((_call, callback) =>
    error ? callback({ code: error, details: 'detalle privado' }) : callback(null, response));
  const reader = new GrpcInvestigationReader({ target: server.target, token: 'credencial-interna' });
  closers.push(server.close, () => reader.close());
  return { reader, server, context: privateContext() };
}
test('lee fechas persistidas y envía solo ID e identidad verificada', async () => {
  const { reader, server, context } = await setup();
  const one = await reader.get('job-test', context);
  const two = await reader.get('job-test', context);
  expect(one).toEqual(two);
  expect(one).toMatchObject({ status: 'PENDING', attempt: 1, createdAt: pendingJob.createdAt });
  expect(server.calls[0].request).toEqual({ jobId: 'job-test', failureCode: '' });
  expect(JSON.parse(String(server.calls[0].metadata.get('x-scamradar-identity')[0]))).toEqual(context.identity);
  expect(server.calls[0].metadata.get('x-internal-token')).toEqual(['credencial-interna']);
});
test('proyecta FAILED y el próximo intento sin calcular fechas', async () => {
  const failed = await setup({ ...pendingJob, status: 'FAILED', attemptCount: 1, failureCode: 'PROVIDER_UNAVAILABLE' });
  expect(await failed.reader.get('job-test', failed.context)).toMatchObject({ status: 'FAILED', attempt: 1 });
  const retry = await setup({ ...pendingJob, attemptCount: 1 });
  expect((await retry.reader.get('job-test', retry.context)).attempt).toBe(2);
});
test('lee informe completado y elimina propiedades ajenas al contrato público', async () => {
  const report = { summary: 'Resumen', evidence: [], contradictions: [], missingInformation: [], recommendedChecks: [] };
  const { reader, context } = await setup({ ...pendingJob, status: 'COMPLETED', attemptCount: 1,
    resultJson: JSON.stringify({ ...report, private: 'oculto' }) });
  expect((await reader.get('job-test', context)).report).toEqual(report);
});
test.each([[status.PERMISSION_DENIED, 'NOT_FOUND'], [status.NOT_FOUND, 'NOT_FOUND'],
  [status.UNAVAILABLE, 'SERVICE_UNAVAILABLE'], [status.UNIMPLEMENTED, 'SERVICE_UNAVAILABLE'],
  [status.FAILED_PRECONDITION, 'CONFLICT'], [status.CANCELLED, 'SERVICE_UNAVAILABLE']])
  ('sanea errores privados de lectura %s', async (code, expected) => {
    const { reader, context } = await setup(pendingJob, code);
    await expect(reader.get('job-test', context)).rejects.toHaveProperty('extensions.code', expected);
  });
test.each([{ ...pendingJob, id: 'another' }, { ...pendingJob, createdAt: '' },
  { ...pendingJob, resultJson: '{bad' }, { ...pendingJob, resultJson: 'x'.repeat(65537) },
  { ...pendingJob, requestPayloadJson: '{bad' },
  { ...pendingJob, requestPayloadJson: JSON.stringify({ kind: 'investigation', extra: 'á'.repeat(32769) }) }, { ...pendingJob, attemptCount: -1 },
  { ...pendingJob, status: 'RUNNING', attemptCount: 0 }, { ...pendingJob, attemptCount: 3 },
  { ...pendingJob, status: 'COMPLETED', attemptCount: 1 }])
  ('rechaza datos incompatibles sin inventar un informe', async (reply) => {
    const { reader, context } = await setup(reply);
    await expect(reader.get('job-test', context)).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
  });
test('oculta trabajos de otro tipo y rechaza entrada o sesión inválidas', async () => {
  const { reader, context } = await setup({ ...pendingJob, requestPayloadJson: '{"kind":"other"}' });
  await expect(reader.get('job-test', context)).rejects.toHaveProperty('extensions.code', 'NOT_FOUND');
  await expect(reader.get('../escape', context)).rejects.toHaveProperty('extensions.code', 'BAD_USER_INPUT');
  await expect(reader.get('job-test', { ...context, identity: undefined })).rejects.toHaveProperty('extensions.code', 'UNAUTHENTICATED');
  await expect(reader.get('job-test', { ...context, deadline: 0 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
});
