import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { createCase, loginAdmin, openReportEventSink, query, register, waitReady } from './history-reports-helpers';

let ownerToken: string;
let otherToken: string;
let adminToken: string;
let reportId: string;
let events: Awaited<ReturnType<typeof openReportEventSink>>;

beforeAll(async () => {
  await waitReady();
  events = await openReportEventSink();
  const [owner, other] = await Promise.all([register(), register()]);
  ownerToken = owner.accessToken;
  otherToken = other.accessToken;
  expect(owner.account.role).toBe('USER');
  expect(other.account.id).not.toBe(owner.account.id);
  adminToken = await loginAdmin();
}, 70000);
afterAll(async () => { await events?.close(); });

test('enumera casos propios con cursor y pagina, y rechaza cursor ajeno o inválido', async () => {
  const firstCase = await createCase(ownerToken, 'Primera oferta de verificación');
  const secondCase = await createCase(ownerToken, 'Segunda oferta de verificación');
  const foreignCase = await createCase(otherToken, 'Oferta privada de la segunda cuenta');
  const first = await query('{cases(page:{first:1}){nodes{id} pageInfo{endCursor hasNextPage}}}', {}, ownerToken);
  expect(first.errors).toBeUndefined();
  expect(first.data.cases.nodes).toHaveLength(1);
  expect(first.data.cases.pageInfo.hasNextPage).toBe(true);
  const second = await query('query($page:PageInput){cases(page:$page){nodes{id} pageInfo{endCursor hasNextPage}}}',
    { page: { first: 1, after: first.data.cases.pageInfo.endCursor } }, ownerToken);
  expect(second.errors).toBeUndefined();
  expect(second.data.cases.pageInfo.hasNextPage).toBe(false);
  expect([...first.data.cases.nodes, ...second.data.cases.nodes].map((item: { id: string }) => item.id))
    .toEqual(expect.arrayContaining([firstCase, secondCase]));
  const own = await query('{cases(page:{first:100}){nodes{id}}}', {}, ownerToken);
  expect(own.data.cases.nodes.map((item: { id: string }) => item.id).sort()).toEqual([firstCase, secondCase].sort());
  const other = await query('{cases(page:{first:100}){nodes{id}}}', {}, otherToken);
  expect(other.data.cases.nodes.map((item: { id: string }) => item.id)).toEqual([foreignCase]);
  const admin = await query('{cases(page:{first:100}){nodes{id}}}', {}, adminToken);
  expect(admin.data.cases.nodes).toEqual([]);
  const foreign = await query('query($page:PageInput){cases(page:$page){nodes{id}}}',
    { page: { first: 1, after: first.data.cases.pageInfo.endCursor } }, otherToken);
  expect(foreign.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  const tampered = await query('{cases(page:{after:"cursor-falsificado"}){nodes{id}}}', {}, ownerToken);
  expect(tampered.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  const invalid = await query('{cases(page:{first:0}){nodes{id}}}', {}, ownerToken);
  expect(invalid.errors[0].extensions.code).toBe('BAD_USER_INPUT');
});

test('crea reporte real privado y reserva la moderación para ADMIN', async () => {
  const created = await query(`mutation($input:CreateReportInput!){createReport(input:$input){id domain status version}}`, {
    input: { domain: 'Reportes-Historial.example.test', description: 'Se solicita un anticipo por una oferta no confirmada.', declaredSeller: 'Vendedor declarado' },
  }, ownerToken);
  expect(created.errors).toBeUndefined();
  expect(created.data.createReport).toMatchObject({ domain: 'reportes-historial.example.test', status: 'PENDING', version: 1 });
  reportId = created.data.createReport.id;
  const own = await query('query($id:ID!){report(id:$id){id description status}}', { id: reportId }, ownerToken);
  expect(own.errors).toBeUndefined();
  expect(own.data.report).toMatchObject({ id: reportId, status: 'PENDING' });
  const foreign = await query('query($id:ID!){report(id:$id){id}}', { id: reportId }, otherToken);
  expect(foreign.data).toBeNull();
  expect(foreign.errors[0].extensions.code).toBe('NOT_FOUND');
  expect((await query('{pendingReports{nodes{id}}}', {}, ownerToken)).errors[0].extensions.code).toBe('FORBIDDEN');
  expect((await query('mutation($input:ReviewReportInput!){reviewReport(input:$input){id}}', {
    input: { reportId, decision: 'VALIDATED', reason: 'Revisión de USER denegada.', expectedVersion: 1 },
  }, ownerToken)).errors[0].extensions.code).toBe('FORBIDDEN');
  const second = await query('mutation($input:CreateReportInput!){createReport(input:$input){id status}}', {
    input: { domain: 'reportes-historial.example.test', description: 'Segundo reporte pendiente de paginación.' },
  }, ownerToken);
  expect(second.errors).toBeUndefined();
});

test('ADMIN lista pendientes, registra motivo y bloquea revisión con versión antigua', async () => {
  const pending = await query('{pendingReports(page:{first:1}){nodes{id status version} pageInfo{endCursor hasNextPage}}}', {}, adminToken);
  expect(pending.errors).toBeUndefined();
  expect(pending.data.pendingReports.nodes).toHaveLength(1);
  expect(pending.data.pendingReports.pageInfo.hasNextPage).toBe(true);
  const next = await query('query($page:PageInput){pendingReports(page:$page){nodes{id status version} pageInfo{endCursor hasNextPage}}}', {
    page: { first: 1, after: pending.data.pendingReports.pageInfo.endCursor },
  }, adminToken);
  expect(next.errors).toBeUndefined();
  expect(next.data.pendingReports.pageInfo.hasNextPage).toBe(false);
  expect([...pending.data.pendingReports.nodes, ...next.data.pendingReports.nodes]).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: reportId, status: 'PENDING', version: 1 }),
  ]));
  const invalidCursor = await query('{pendingReports(page:{after:"cursor-falsificado"}){nodes{id}}}', {}, adminToken);
  expect(invalidCursor.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  const invalid = await query('mutation($input:ReviewReportInput!){reviewReport(input:$input){id}}', {
    input: { reportId, decision: 'VALIDATED', reason: ' ', expectedVersion: 1 },
  }, adminToken);
  expect(invalid.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  const reviewed = await query('mutation($input:ReviewReportInput!){reviewReport(input:$input){id status version reviews{decision reason}}}', {
    input: { reportId, decision: 'VALIDATED', reason: 'Antecedentes revisados según el procedimiento de prueba.', expectedVersion: 1 },
  }, adminToken);
  expect(reviewed.errors).toBeUndefined();
  expect(reviewed.data.reviewReport).toMatchObject({ id: reportId, status: 'VALIDATED', version: 2,
    reviews: [{ decision: 'VALIDATED', reason: 'Antecedentes revisados según el procedimiento de prueba.' }] });
  expect(await events.read()).toMatchObject({ eventType: 'ReportValidated', payload: { reportId } });
  const conflict = await query('mutation($input:ReviewReportInput!){reviewReport(input:$input){id}}', {
    input: { reportId, decision: 'DISCARDED', reason: 'Intento de sobrescribir versión anterior.', expectedVersion: 1 },
  }, adminToken);
  expect(conflict.errors[0].extensions.code).toBe('CONFLICT');
});
