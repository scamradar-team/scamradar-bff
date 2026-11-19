import { afterEach, expect, jest, test } from '@jest/globals';
import { RestInvestigatorGateway, UnavailableInvestigatorGateway } from '../../src/investigations/rest.gateway';
import { investigationInput, mapInvestigation } from '../../src/investigations/validation';
import { privateContext, pendingInvestigation } from '../support/services-fixtures';

const endpoint = { url: 'http://investigator.test:8000', token: 'credencial-interna-ficticia' };
const reply = (value: unknown = pendingInvestigation) => new Response(JSON.stringify(value), { status: 202, headers: { 'content-type': 'application/json' } });
afterEach(() => { jest.restoreAllMocks(); });
test('envía identidad verificada y clave explícita, sin token del usuario', async () => {
  const fetcher = jest.fn<typeof fetch>().mockImplementation(async () => reply());
  const gateway = new RestInvestigatorGateway(endpoint, fetcher);
  const context = privateContext();
  await expect(gateway.submit({ id: 'case-test', idempotencyKey: 'key' }, false, context)).resolves.toEqual(pendingInvestigation);
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toBe('http://investigator.test:8000/v1/investigations');
  expect(options?.redirect).toBe('error');
  expect(JSON.parse(String(options?.body))).toEqual({ caseId: 'case-test', idempotencyKey: 'key', identity: context.identity });
  expect(new Headers(options?.headers).get('authorization')).toBe(`Bearer ${endpoint.token}`);
  await gateway.submit({ id: 'job-test', idempotencyKey: 'retry-key' }, true, context);
  expect(fetcher.mock.calls[1][0]).toBe('http://investigator.test:8000/v1/investigations/job-test/retry');
});
test.each([[400, 'BAD_USER_INPUT'], [401, 'SERVICE_UNAVAILABLE'], [403, 'NOT_FOUND'], [404, 'NOT_FOUND'], [409, 'CONFLICT'],
  [429, 'RATE_LIMITED'], [503, 'SERVICE_UNAVAILABLE'], [504, 'TIMEOUT'], [500, 'INTERNAL_ERROR']])
  ('sanea el fallo HTTP %s sin reintentar la mutación', async (status, code) => {
    const fetcher = jest.fn<typeof fetch>().mockResolvedValue(new Response('dato privado', { status }));
    const gateway = new RestInvestigatorGateway(endpoint, fetcher);
    await expect(gateway.submit({ id: 'case-test', idempotencyKey: 'key' }, false, privateContext())).rejects.toHaveProperty('extensions.code', code);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
test('falla cerrado sin sesión, sin destino o con deadline vencido', async () => {
  const fetcher = jest.fn<typeof fetch>(); const gateway = new RestInvestigatorGateway(endpoint, fetcher);
  await expect(gateway.submit({ id: 'case-test', idempotencyKey: 'key' }, false, { ...privateContext(), identity: undefined })).rejects.toHaveProperty('extensions.code', 'UNAUTHENTICATED');
  await expect(gateway.submit({ id: 'case-test', idempotencyKey: 'key' }, false, { ...privateContext(), deadline: 0 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
  await expect(new UnavailableInvestigatorGateway().submit()).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
  expect(fetcher).not.toHaveBeenCalled();
});
test('cancela por timeout y no reintenta fallos de red', async () => {
  const fetcher = jest.fn<typeof fetch>().mockImplementation((_url, options) => new Promise((_resolve, reject) => {
    options!.signal!.addEventListener('abort', () => reject(new Error('cancelado')), { once: true });
  }));
  const gateway = new RestInvestigatorGateway(endpoint, fetcher);
  await expect(gateway.submit({ id: 'case-test', idempotencyKey: 'key' }, false,
    { ...privateContext(), deadline: Date.now()+30 })).rejects.toHaveProperty('extensions.code', 'TIMEOUT');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
test.each([new Response('malformed', { status: 202 }), reply({ ...pendingInvestigation, caseId: 'other' }),
  new Response('x'.repeat(65537), { status: 202, headers: { 'content-type': 'application/json' } }),
  new Response('{bad', { status: 202, headers: { 'content-type': 'application/json' } })])
  ('rechaza contrato, formato y tamaño incorrectos', async (response) => {
    const gateway = new RestInvestigatorGateway(endpoint, jest.fn<typeof fetch>().mockResolvedValue(response));
    await expect(gateway.submit({ id: 'case-test', idempotencyKey: 'key' }, false, privateContext())).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
  });
test('valida inputs sin aceptar identidad o propietario del cliente', () => {
  expect(investigationInput({ caseId: 'case-test', idempotencyKey: 'key' }, false)).toEqual({ id: 'case-test', idempotencyKey: 'key' });
  expect(investigationInput({ investigationId: 'job-test', idempotencyKey: 'key' }, true).id).toBe('job-test');
  for (const value of [null, {}, { caseId: '../escape', idempotencyKey: 'key' },
    { caseId: 'case-test', idempotencyKey: '' }, { caseId: 'case-test', idempotencyKey: 'key', identity: {} }]) {
    expect(() => investigationInput(value, false)).toThrow();
  }
});
test('valida estados e informe sin inventar contenido o filtrar extras', () => {
  const failed = { ...pendingInvestigation, status: 'FAILED', failureCode: 'PROVIDER_UNAVAILABLE' };
  expect(mapInvestigation(failed).failureCode).toBe('PROVIDER_UNAVAILABLE');
  const complete = { ...pendingInvestigation, status: 'COMPLETED', report: { summary: 'Resumen', evidence: [
    { source: 'analysis', evidenceId: 'e-1', description: 'Señal', private: 'oculto' }], contradictions: [], missingInformation: [], recommendedChecks: [] } };
  expect(JSON.stringify(mapInvestigation(complete))).not.toContain('oculto');
  for (const value of [null, { ...pendingInvestigation, attempt: 0 }, { ...failed, failureCode: null },
    { ...pendingInvestigation, report: {} }, { ...complete, report: null }, { ...complete, report: { summary: '' } }]) {
    expect(() => mapInvestigation(value)).toThrow();
  }
});
