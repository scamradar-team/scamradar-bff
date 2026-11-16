import { afterEach, beforeEach, expect, test } from '@jest/globals';
import request from 'supertest';
import { createApplication } from '../../src/application';
import { PublicError } from '../../src/security/errors';
import { TokenService } from '../../src/security/token.service';
import { fakeAccounts, testConfig, user } from '../support/auth-fixtures';
import { caseFixture, fakeCases } from '../support/cases-fixtures';

let runtime: Awaited<ReturnType<typeof createApplication>>;
let cases: ReturnType<typeof fakeCases>;
const config = testConfig();
const token = new TokenService(config).issue(user).accessToken;
const input = { offerText: 'Texto de la oferta', declaredSeller: 'Vendedor' };
const mutation = 'mutation($input:CreateCaseInput!){createCase(input:$input){id status}}';
beforeEach(async () => { cases = fakeCases(); runtime = await createApplication(config, fakeAccounts(), cases); });
afterEach(async () => { await runtime.close(); });
function send(query: string, variables?: object, authorization = token) {
  return request(runtime.app.getHttpServer()).post('/graphql').set('authorization', `Bearer ${authorization}`)
    .set('x-scamradar-identity', JSON.stringify({ subjectId: 'ajeno', role: 'ADMIN' })).send({ query, variables });
}
test('crea y consulta por GraphQL con identidad verificada, nunca del navegador', async () => {
  expect((await send(mutation, { input })).body.data.createCase).toEqual({ id: caseFixture.id, status: 'COMPLETED' });
  const result = await send('query($id:ID!){case(id:$id){id offerUrl domain} analysis(caseId:$id){score band}}', { id: caseFixture.id });
  expect(result.body.data).toEqual({ case: { id: caseFixture.id, offerUrl: null, domain: null }, analysis: { score: 0, band: 'LOW' } });
  expect(cases.create.mock.calls[0][1].identity).toMatchObject({ subjectId: user.id, role: 'USER' });
  expect(cases.get).toHaveBeenCalledWith(caseFixture.id, expect.objectContaining({ identity: expect.objectContaining({ subjectId: user.id }) }));
});
test('sin sesión no se invoca el servicio privado', async () => {
  const result = await send(mutation, { input }, 'token-invalido');
  expect(result.body.errors[0].extensions.code).toBe('UNAUTHENTICATED');
  expect(cases.create).not.toHaveBeenCalled();
});
test('entrada inválida o propietario arbitrario no llega al gateway', async () => {
  expect((await send(mutation, { input: { ...input, offerText: '' } })).body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect((await send(mutation, { input: { ...input, ownerId: 'ajeno' } })).body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect(cases.create).not.toHaveBeenCalled();
});
test('ausencia de análisis no se convierte en puntuación cero', async () => {
  cases.analysis.mockResolvedValue(null);
  expect((await send('{ analysis(caseId:"case-test"){score} }')).body.data.analysis).toBeNull();
});
test.each(['NOT_FOUND', 'SERVICE_UNAVAILABLE', 'TIMEOUT'] as const)('conserva el código público %s', async (code) => {
  cases.get.mockRejectedValue(new PublicError(code));
  const result = await send('{ case(id:"case-test"){id} }');
  expect(result.body.errors[0].extensions.code).toBe(code);
});
test('los errores internos no filtran detalles', async () => {
  cases.create.mockRejectedValue(new Error('credencial-interna-privada'));
  const result = await send(mutation, { input });
  expect(result.body.errors[0].extensions.code).toBe('INTERNAL_ERROR');
  expect(JSON.stringify(result.body)).not.toContain('credencial-interna-privada');
});
