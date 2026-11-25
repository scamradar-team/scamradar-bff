import { afterEach, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApplication } from '../../src/application';
import { PublicError } from '../../src/security/errors';
import { TokenService } from '../../src/security/token.service';
import { ServiceOperations, createServiceGateways } from '../../src/services/operations';
import { fakeAccounts, testConfig, user } from '../support/auth-fixtures';
import { fakeCases, caseFixture } from '../support/cases-fixtures';
import { fakeServices, privateContext, pendingInvestigation } from '../support/services-fixtures';

const config = testConfig(); const token = new TokenService(config).issue(user).accessToken;
const runtimes: Awaited<ReturnType<typeof createApplication>>[] = [];
afterEach(async () => { for (const runtime of runtimes.splice(0)) await runtime.close(); });
async function setup(services = fakeServices()) {
  const runtime = await createApplication(config, fakeAccounts(), fakeCases(), services);
  runtimes.push(runtime);
  const send = (query: string, variables?: object, bearer = token) => request(runtime.app.getHttpServer()).post('/graphql')
    .set('authorization', `Bearer ${bearer}`).set('x-scamradar-identity', '{"role":"ADMIN","subjectId":"otro"}').send({ query, variables });
  return { send, services };
}
const start = 'mutation($input:StartInvestigationInput!){startInvestigation(input:$input){id caseId status}}';
const input = { caseId: 'case-test', idempotencyKey: 'key' };
test('GraphQL conecta antecedentes y REST con identidad de sesión', async () => {
  const { send, services } = await setup();
  expect((await send('{domainReports(domain:"example.test"){nodes{id status} pageInfo{hasNextPage}}}')).body.errors).toBeUndefined();
  expect((await send(start, { input })).body.data.startInvestigation.status).toBe('PENDING');
  expect(services.investigator.submit).toHaveBeenCalledWith({ id: 'case-test', idempotencyKey: 'key' }, false,
    expect.objectContaining({ identity: expect.objectContaining({ subjectId: user.id, role: 'USER' }) }));
  expect((await send('mutation {retryInvestigation(input:{investigationId:"job-test",idempotencyKey:"retry"}){id}}')).body.data.retryInvestigation.id).toBe('job-test');
});
test('sin sesión o con propietario arbitrario no llama al adaptador', async () => {
  const { send, services } = await setup();
  expect((await send(start, { input }, 'invalid')).body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
  expect((await send(start, { input: { ...input, ownerId: 'otro' } })).body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(services.investigator.submit).not.toHaveBeenCalled();
});
test('la caída del investigador no bloquea casos ni resultados de reglas', async () => {
  const services = createServiceGateways(config);
  const { send } = await setup(services);
  expect((await send(start, { input })).body.errors[0].extensions.code).toBe('SERVICE_UNAVAILABLE');
  const response = await send('{case(id:"case-test"){id} analysis(caseId:"case-test"){score}}');
  expect(response.body.data).toEqual({ case: { id: caseFixture.id }, analysis: { score: 0 } });
  expect((await send('{investigation(id:"job-test"){status}}')).body.errors[0].extensions.code).toBe('SERVICE_UNAVAILABLE');
  expect((await send('{domainReports(domain:"example.test"){nodes{id}}}')).body.errors[0].extensions.code).toBe('SERVICE_UNAVAILABLE');
});
test('conflictos conservan código y correlación sin detalles de proveedor', async () => {
  const services = fakeServices(); services.investigator.submit = async () => { throw new PublicError('CONFLICT'); };
  const { send } = await setup(services);
  const response = (await send(start, { input })).body;
  expect(response.errors[0].extensions.code).toBe('CONFLICT');
  expect(response.errors[0].extensions.correlationId).toBeTruthy();
});
test('sin identidad el caso de uso falla cerrado', () => {
  expect(() => new ServiceOperations(fakeServices()).execute('domainReports', {}, { ...privateContext(), identity: undefined })).toThrow();
});

test('un fallo del modelo conserva estado FAILED y permite consultar el análisis', async () => {
  const services = fakeServices();
  services.investigator.submit = async () => ({ ...pendingInvestigation, status: 'FAILED', failureCode: 'PROVIDER_UNAVAILABLE' });
  const { send } = await setup(services);
  const result = await send('mutation($input:StartInvestigationInput!){startInvestigation(input:$input){status failureCode report{summary}}}', { input });
  expect(result.body.data.startInvestigation).toEqual({ status: 'FAILED', failureCode: 'PROVIDER_UNAVAILABLE', report: null });
  expect((await send('{analysis(caseId:"case-test"){score}}')).body.data.analysis.score).toBe(0);
});


test('la consulta de investigación usa únicamente identidad verificada e ID', async () => {
  const { send, services } = await setup();
  const result = await send('{investigation(id:"job-test"){id status createdAt report{summary}}}');
  expect(result.body.errors).toBeUndefined();
  expect(result.body.data.investigation.status).toBe('PENDING');
  expect(services.investigations.get).toHaveBeenCalledWith('job-test',
    expect.objectContaining({ identity: expect.objectContaining({ subjectId: user.id, role: 'USER' }) }));
});
