import { join } from 'node:path';
import { Server, ServerCredentials, loadPackageDefinition, type handleUnaryCall,
  type Metadata } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';

export const pendingJob = { id: 'job-test', caseId: 'case-test', status: 'PENDING',
  attemptCount: 0, maxAttempts: 3, requestPayloadJson: '{"kind":"investigation"}', resultJson: '',
  failureCode: '', createdAt: '2026-11-25T12:00:00.123456Z', updatedAt: '2026-11-25T12:00:00.123456Z' };
export async function startInvestigationDouble(handler?: handleUnaryCall<any, any>) {
  const loaded = loadPackageDefinition(loadSync(join(process.cwd(), 'contracts/grpc/cases.proto'), { defaults: true }));
  const service = (loaded.scamradar as any).cases.v1.Cases;
  const calls: { request: { jobId: string }; metadata: Metadata }[] = [];
  const server = new Server();
  server.addService(service.service, { GetInvestigationJob: (call: any, callback: any) => {
    calls.push({ request: call.request, metadata: call.metadata });
    if (handler) handler(call, callback); else callback(null, pendingJob);
  } });
  const port = await new Promise<number>((resolve, reject) => server.bindAsync('127.0.0.1:0',
    ServerCredentials.createInsecure(), (error, value) => error ? reject(error) : resolve(value)));
  return { target: `127.0.0.1:${port}`, calls, close: () => server.forceShutdown() };
}
