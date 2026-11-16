import { afterEach, expect, test } from '@jest/globals';
import { status } from '@grpc/grpc-js';
import { GrpcCasesGateway } from '../../src/cases/grpc-cases.gateway';
import { requestContext, testConfig } from '../support/auth-fixtures';
import { startCasesDouble } from '../support/cases-grpc-double';
import { analysisFixture, caseFixture } from '../support/cases-fixtures';

const closers: (() => void)[] = [];
afterEach(() => { closers.splice(0).reverse().forEach((close) => close()); });
async function setup(handlers = {}) {
  const server = await startCasesDouble(handlers);
  closers.push(server.close);
  const gateway = new GrpcCasesGateway(testConfig({ accountsTarget: server.target, accountsToken: 'credencial-de-pruebas' }));
  closers.push(() => gateway.close());
  const context = requestContext({ identity: { subjectId: 'user-test', role: 'USER', correlationId: 'test', authVersion: 1 } });
  return { server, gateway, context };
}
test('transporta oferta y contexto autenticado sin propietario cliente', async () => {
  const { server, gateway, context } = await setup();
  const input = { offerText: 'Oferta', declaredSeller: 'Vendedor' };
  await expect(gateway.create(input, context)).resolves.toEqual(caseFixture);
  await expect(gateway.get(caseFixture.id, context)).resolves.toEqual(caseFixture);
  await expect(gateway.analysis(caseFixture.id, context)).resolves.toEqual(analysisFixture);
  expect(server.calls[0].request).toEqual(input);
  expect(server.calls[0].metadata.get('x-internal-token')).toEqual(['credencial-de-pruebas']);
  expect(JSON.parse(String(server.calls[0].metadata.get('x-scamradar-identity')[0]))).toEqual(context.identity);
});
test('no llama sin identidad ni con deadline vencido', async () => {
  const { server, gateway, context } = await setup();
  await expect(gateway.get(caseFixture.id, { ...context, identity: undefined })).rejects.toHaveProperty('extensions.code', 'UNAUTHENTICATED');
  await expect(gateway.get(caseFixture.id, { ...context, deadline: 0 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
  expect(server.calls).toHaveLength(0);
});
test('found=false representa ausencia de análisis', async () => {
  const { gateway, context } = await setup({ GetAnalysis: (_call: unknown, callback: any) => callback(null, { found: false }) });
  await expect(gateway.analysis(caseFixture.id, context)).resolves.toBeNull();
});
test('rechaza una respuesta que corresponde a otro caso', async () => {
  const { gateway, context } = await setup();
  await expect(gateway.get('otro', context)).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
});
test.each([
  [status.INVALID_ARGUMENT, 'BAD_USER_INPUT'], [status.NOT_FOUND, 'NOT_FOUND'],
  [status.UNAVAILABLE, 'SERVICE_UNAVAILABLE'], [status.DEADLINE_EXCEEDED, 'TIMEOUT'],
  [status.UNAUTHENTICATED, 'UNAUTHENTICATED'], [status.INTERNAL, 'INTERNAL_ERROR'],
])('sanea el error gRPC %s', async (code, expected) => {
  const { gateway, context } = await setup({ GetCase: (_call: unknown, callback: any) => callback({ code, details: 'dato-privado' }) });
  await expect(gateway.get(caseFixture.id, context)).rejects.toMatchObject({ extensions: { code: expected } });
});
test('el deadline limita la espera real', async () => {
  const { gateway, context } = await setup({ GetCase: () => {} });
  await expect(gateway.get(caseFixture.id, { ...context, deadline: Date.now() + 50 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
});
