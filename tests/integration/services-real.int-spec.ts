import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { GrpcAccountsGateway } from '../../src/accounts/grpc-accounts.gateway';
import { loadConfig } from '../../src/config';

const endpoint = process.env.BFF_TEST_URL;
if (!endpoint) throw new Error('La prueba requiere BFF_TEST_URL.');
let token = '';
let caseId = '';
let accounts: GrpcAccountsGateway;
const email = `servicios-${randomUUID()}@example.test`;
const password = `ClaveTemporal-${randomUUID()}`;
async function query(document: string, variables?: object) {
  const response = await fetch(endpoint!, { method: 'POST', headers: { 'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query: document, variables }),
    signal: AbortSignal.timeout(6000) });
  return response.json();
}
beforeAll(async () => {
  accounts = new GrpcAccountsGateway(loadConfig({ JWT_SECRET: process.env.TEST_JWT_SECRET,
    ACCOUNTS_PROTO_PATH: `${process.cwd()}/contracts/grpc/analysis.proto`, ACCOUNTS_GRPC_TARGET: process.env.ACCOUNTS_TEST_TARGET,
    ACCOUNTS_INTERNAL_TOKEN: process.env.TEST_INTERNAL_TOKEN, ACCOUNTS_ALLOW_INSECURE: 'true' }));
  const until = Date.now()+60000;
  while (true) {
    let ready = false;
    try { await accounts.authenticate({ email, password }, { correlationId: randomUUID(), deadline: Date.now()+1000 }); }
    catch (error) { ready = (error as { extensions?: { code?: string } }).extensions?.code === 'UNAUTHENTICATED'; }
    try { if (ready && (await query('{me{id}}')).errors[0].extensions.code === 'UNAUTHENTICATED') break; } catch { /* Espera acotada de arranque. */ }
    if (Date.now()>until) throw new Error('Los servicios de cuentas/BFF no iniciaron a tiempo.');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const registered = await query('mutation($input:RegisterInput!){register(input:$input){accessToken}}', { input: { email, password } });
  expect(registered.errors).toBeUndefined(); token = registered.data.register.accessToken;
}, 65000);
afterAll(() => accounts?.close());

test('GraphQL crea un caso real y recupera reglas/evidencias persistidas', async () => {
  const created = await query('mutation {createCase(input:{offerText:"Paga un anticipo.",declaredSeller:"Prueba"}){id}}');
  expect(created.errors).toBeUndefined(); caseId = created.data.createCase.id;
  const result = await query('query($id:ID!){case(id:$id){id} analysis(caseId:$id){score evidence{id}}}', { id: caseId });
  expect(result.data.analysis.score).toBe(40);
  expect(result.data.analysis.evidence.length).toBeGreaterThan(0);
});
test('GraphQL consulta el servicio real de antecedentes y su base vacía', async () => {
  const until = Date.now()+45000;
  let result;
  do {
    result = await query('{domainReports(domain:"example.test"){nodes{id status} pageInfo{hasNextPage endCursor}}}');
    if (!result.errors) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  } while (Date.now()<until);
  expect(result.errors).toBeUndefined();
  expect(result.data.domainReports).toEqual({ nodes: [], pageInfo: { hasNextPage: false, endCursor: null } });
}, 50000);
test('conserva errores reales del contrato de reportes', async () => {
  const result = await query('{domainReports(domain:"https://ruta/invalida"){nodes{id}}}');
  expect(result.errors[0].extensions.code).toBe('BAD_USER_INPUT');
});
test('el REST real falla por persistencia pendiente y no bloquea análisis', async () => {
  const result = await query('mutation($input:StartInvestigationInput!){startInvestigation(input:$input){id}}',
    { input: { caseId, idempotencyKey: randomUUID() } });
  expect(result.errors[0].extensions.code).toBe('SERVICE_UNAVAILABLE');
  const analysis = await query('query($id:ID!){analysis(caseId:$id){score}}', { id: caseId });
  expect(analysis.errors).toBeUndefined(); expect(analysis.data.analysis.score).toBe(40);
});
test('el estado sin contrato persistido falla explícitamente', async () => {
  const result = await query('{investigation(id:"job-test"){status}}');
  expect(result.errors[0].extensions.code).toBe('SERVICE_UNAVAILABLE');
});
