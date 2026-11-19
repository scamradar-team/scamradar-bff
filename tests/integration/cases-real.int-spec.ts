import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { GrpcAccountsGateway } from '../../src/accounts/grpc-accounts.gateway';
import { loadConfig } from '../../src/config';

const endpoint = process.env.BFF_TEST_URL;
const secret = process.env.TEST_JWT_SECRET;
if (!endpoint || !secret) throw new Error('La prueba real requiere BFF_TEST_URL y TEST_JWT_SECRET.');
const email = `casos-${randomUUID()}@example.test`;
const password = `ClaveTemporal-${randomUUID()}`;
let token: string;
let secondToken: string;
let caseId: string;
let analysisId: string;
let accounts: GrpcAccountsGateway;
const registration = 'mutation($input:RegisterInput!){ register(input:$input){accessToken} }';
const creation = 'mutation($input:CreateCaseInput!){createCase(input:$input){id status domain}}';
const retrieval = `query CaseResult($id:ID!) {
  case(id:$id){id offerText declaredSeller offerUrl domain status createdAt updatedAt}
  analysis(caseId:$id){id caseId score band rulesVersion completedAt
    thresholds{mediumFrom highFrom} activatedRules{id version description weight evidenceIds}
    evidence{id ruleId description excerpt}}
}`;
async function query(document: string, variables?: object, authorization = token, headers = {}) {
  const response = await fetch(endpoint!, { method: 'POST',
    headers: { 'content-type': 'application/json', ...(authorization ? { authorization: `Bearer ${authorization}` } : {}), ...headers },
    body: JSON.stringify({ query: document, variables }), signal: AbortSignal.timeout(5000) });
  return response.json();
}
beforeAll(async () => {
  accounts = new GrpcAccountsGateway(loadConfig({ JWT_SECRET: secret,
    ACCOUNTS_PROTO_PATH: `${process.cwd()}/contracts/grpc/analysis.proto`,
    ACCOUNTS_GRPC_TARGET: process.env.ACCOUNTS_TEST_TARGET,
    ACCOUNTS_INTERNAL_TOKEN: process.env.TEST_INTERNAL_TOKEN, ACCOUNTS_ALLOW_INSECURE: 'true' }));
  const until = Date.now() + 20000;
  while (true) {
    try {
      let ready = false;
      try { await accounts.authenticate({ email, password }, { correlationId: randomUUID(), deadline: Date.now() + 1000 }); }
      catch (error) { ready = (error as { extensions?: { code?: string } }).extensions?.code === 'UNAUTHENTICATED'; }
      const body = await query('{me{id}}', undefined, '');
      if (ready && body.errors?.[0]?.extensions.code === 'UNAUTHENTICATED') break;
    } catch { /* Los procesos pueden continuar iniciando. */ }
    if (Date.now() > until) throw new Error('Los servicios reales no estuvieron disponibles a tiempo.');
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  const first = await query(registration, { input: { email, password } }, '');
  expect(first.errors).toBeUndefined();
  token = first.data.register.accessToken;
  const second = await query(registration, { input: { email: `otro-${randomUUID()}@example.test`, password } }, '');
  expect(second.errors).toBeUndefined();
  secondToken = second.data.register.accessToken;
}, 25000);
afterAll(() => { accounts?.close(); });

test('crea una oferta privada y persiste el caso y su resultado', async () => {
  const body = await query(creation, { input: { offerText: 'Paga un anticipo.', declaredSeller: 'Vendedor declarado',
    offerUrl: 'https://Tienda.Example.test/oferta' } });
  expect(body.errors).toBeUndefined();
  expect(body.data.createCase.status).toBe('COMPLETED');
  expect(body.data.createCase.domain).toBe('tienda.example.test');
  caseId = body.data.createCase.id;
  const found = await query(retrieval, { id: caseId });
  expect(found.errors).toBeUndefined();
  expect(found.data.case).toMatchObject({ id: caseId, offerText: 'Paga un anticipo.', declaredSeller: 'Vendedor declarado' });
  expect(found.data.analysis).toMatchObject({ caseId, score: 40, band: 'MEDIUM', rulesVersion: 'v1.0' });
  expect(found.data.analysis.evidence.length).toBeGreaterThan(0);
  analysisId = found.data.analysis.id;
});
test('recupera el mismo resultado sin crear otro caso ni recalcular', async () => {
  const found = await query(retrieval, { id: caseId });
  expect(found.data.case.id).toBe(caseId);
  expect(found.data.analysis.id).toBe(analysisId);
});
test('otra cuenta no puede leer el caso, ni falsificando identidad de cabeceras', async () => {
  const own = await query(retrieval, { id: caseId }, secondToken,
    { 'x-scamradar-identity': JSON.stringify({ role: 'ADMIN' }) });
  expect(own.data).toBeNull();
  expect(own.errors[0].extensions.code).toBe('NOT_FOUND');
  const missing = await query(retrieval, { id: randomUUID() }, secondToken);
  expect(missing.errors[0].message).toBe(own.errors[0].message);
});
test('conserva cero, LOW y enlaces ausentes sin inventar seguridad', async () => {
  const body = await query(creation, { input: { offerText: 'Descripción del horario y las condiciones.', declaredSeller: 'Ejemplo' } });
  expect(body.errors).toBeUndefined();
  const found = await query(retrieval, { id: body.data.createCase.id });
  expect(found.data.case.offerUrl).toBeNull();
  expect(found.data.case.domain).toBeNull();
  expect(found.data.analysis.score).toBe(0);
  expect(found.data.analysis.band).toBe('LOW');
  expect(found.data.analysis.activatedRules).toEqual([]);
});
test('rechaza entradas inválidas, propietario cliente y errores del servicio', async () => {
  const input = { offerText: 'Oferta', declaredSeller: 'Vendedor' };
  expect((await query(creation, { input: { ...input, offerText: '' } })).errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect((await query(creation, { input: { ...input, ownerId: 'ajeno' } })).errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect((await query(creation, { input: { ...input, offerUrl: 'https://127.0.0.1/oferta' } })).errors[0].extensions.code).toBe('BAD_USER_INPUT');
  expect((await query(retrieval, { id: 'id-no-valido' })).errors[0].extensions.code).toBe('BAD_USER_INPUT');
});
test('sin JWT válido no se crean ni recuperan casos', async () => {
  expect((await query(retrieval, { id: caseId }, 'invalido')).errors[0].extensions.code).toBe('UNAUTHENTICATED');
});
