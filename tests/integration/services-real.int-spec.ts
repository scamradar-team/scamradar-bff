import { beforeAll, expect, test } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { writeFileSync, rmSync } from 'node:fs';
import { jobFields, query, register, waitJob, waitReady } from './service-helpers';

let token = '', otherToken = '', caseId = '', jobId = '';
const startKey = randomUUID();
const start = `mutation($input:StartInvestigationInput!){startInvestigation(input:$input){${jobFields}}}`;
const retry = `mutation($input:RetryInvestigationInput!){retryInvestigation(input:$input){${jobFields}}}`;
const control = process.env.TEST_CONTROL_DIR || '/control';
beforeAll(async () => {
  await waitReady();
  token = await register(); otherToken = await register();
}, 65000);
test('GraphQL crea un caso real y recupera reglas/evidencias persistidas', async () => {
  const created = await query('mutation {createCase(input:{offerText:"Paga un anticipo.",declaredSeller:"Prueba"}){id}}', {}, token);
  expect(created.errors).toBeUndefined(); caseId = created.data.createCase.id;
  const result = await query('query($id:ID!){case(id:$id){id} analysis(caseId:$id){score evidence{id}}}', { id: caseId }, token);
  expect(result.errors).toBeUndefined();
  expect(result.data.analysis.score).toBe(40);
  expect(result.data.analysis.evidence.length).toBeGreaterThan(0);
});
test('GraphQL consulta antecedentes reales y distingue dominio inválido', async () => {
  const result = await query('{domainReports(domain:"example.test"){nodes{id status} pageInfo{hasNextPage endCursor}}}', {}, token);
  expect(result.errors).toBeUndefined();
  expect(result.data.domainReports).toEqual({ nodes: [], pageInfo: { hasNextPage: false, endCursor: null } });
  const invalid = await query('{domainReports(domain:"https://ruta/invalida"){nodes{id}}}', {}, token);
  expect(invalid.errors[0].extensions.code).toBe('BAD_USER_INPUT');
});
test('REST acepta y MCP guarda un informe que GraphQL recupera por gRPC', async () => {
  writeFileSync(`${control}/provider-pause`, '');
  try {
    const accepted = await query(start, { input: { caseId, idempotencyKey: startKey } }, token);
    expect(accepted.errors).toBeUndefined(); jobId = accepted.data.startInvestigation.id;
    expect(accepted.data.startInvestigation.status).toBe('PENDING');
    expect((await waitJob(jobId, token, 'RUNNING')).report).toBeNull();
  } finally { rmSync(`${control}/provider-pause`, { force: true }); }
  const completed = await waitJob(jobId, token, 'COMPLETED');
  expect(completed.report.evidence.some((item: { source: string }) => item.source === 'analysis')).toBe(true);
  expect(completed.failureCode).toBeNull();
  const repeated = await query(start, { input: { caseId, idempotencyKey: startKey } }, token);
  expect(repeated.errors).toBeUndefined();
  expect(repeated.data.startInvestigation).toEqual(completed);
}, 30000);
test('el estado y el informe no son accesibles por otro usuario o un ID inexistente', async () => {
  const denied = await query('query($id:ID!){investigation(id:$id){status}}', { id: jobId }, otherToken);
  expect(denied.errors[0].extensions.code).toBe('NOT_FOUND');
  const missing = await query('query($id:ID!){investigation(id:$id){status}}', { id: randomUUID() }, token);
  expect(missing.errors[0].extensions.code).toBe('NOT_FOUND');
  const foreign = await query(start, { input: { caseId, idempotencyKey: randomUUID() } }, otherToken);
  expect(foreign.errors[0].extensions.code).toBe('NOT_FOUND');
});
test('fallo real del proveedor simulado conserva análisis y admite reintento idempotente', async () => {
  writeFileSync(`${control}/provider-fail`, '');
  let failedId = '';
  try {
    const accepted = await query(start, { input: { caseId, idempotencyKey: randomUUID() } }, token);
    expect(accepted.errors).toBeUndefined(); failedId = accepted.data.startInvestigation.id;
    const failed = await waitJob(failedId, token, 'FAILED');
    expect(failed.failureCode).toBe('PROVIDER_UNAVAILABLE'); expect(failed.report).toBeNull();
    const analysis = await query('query($id:ID!){analysis(caseId:$id){score}}', { id: caseId }, token);
    expect(analysis.errors).toBeUndefined(); expect(analysis.data.analysis.score).toBe(40);
  } finally { rmSync(`${control}/provider-fail`, { force: true }); }
  const input = { investigationId: failedId, idempotencyKey: randomUUID() };
  expect((await query(retry, { input }, token)).errors).toBeUndefined();
  const completed = await waitJob(failedId, token, 'COMPLETED');
  expect(completed.attempt).toBe(2);
  const repeated = await query(retry, { input }, token);
  expect(repeated.errors).toBeUndefined(); expect(repeated.data.retryInvestigation).toEqual(completed);
}, 30000);
