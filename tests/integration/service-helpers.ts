import { expect } from '@jest/globals';
import { randomUUID } from 'node:crypto';

const endpoint = process.env.BFF_TEST_URL;
if (!endpoint) throw new Error('La prueba requiere BFF_TEST_URL.');
export async function query(document: string, variables: object = {}, token = '') {
  const response = await fetch(endpoint!, { method: 'POST', headers: { 'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query: document, variables }),
    signal: AbortSignal.timeout(8000) });
  return response.json();
}
export async function register() {
  const result = await query('mutation($input:RegisterInput!){register(input:$input){accessToken}}',
    { input: { email: `servicios-${randomUUID()}@example.test`, password: `ClaveTemporal-${randomUUID()}` } });
  expect(result.errors).toBeUndefined();
  return result.data.register.accessToken as string;
}
export async function waitReady() {
  const until = Date.now() + 60000;
  while (Date.now() < until) {
    try {
      if ((await query('{me{id}}')).errors[0].extensions.code === 'UNAUTHENTICATED') return;
    } catch { /* Espera acotada de los procesos. */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('El BFF no inició a tiempo.');
}
export const jobFields = 'id caseId status attempt createdAt updatedAt failureCode report{summary evidence{source evidenceId description} contradictions missingInformation recommendedChecks}';
export async function waitJob(id: string, token: string, expected: string) {
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    const result = await query(`query($id:ID!){investigation(id:$id){${jobFields}}}`, { id }, token);
    expect(result.errors).toBeUndefined();
    const job = result.data.investigation;
    if (job.status === expected) return job;
    if (['COMPLETED', 'FAILED'].includes(job.status)) throw new Error(`Estado inesperado: ${job.status}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('La investigación no alcanzó el estado esperado.');
}
