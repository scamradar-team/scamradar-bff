import { join } from 'node:path';
import { Server, ServerCredentials, loadPackageDefinition, type GrpcObject,
  type ServiceClientConstructor, type handleUnaryCall, type Metadata } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';

export async function startWorkflowReportsDouble(handlers: Record<string, handleUnaryCall<any, any>> = {}) {
  const legacy = loadPackageDefinition(loadSync(join(process.cwd(), 'contracts/grpc/reports.proto'), { defaults: true, enums: String }));
  const workflow = loadPackageDefinition(loadSync(join(process.cwd(), 'contracts/grpc/report_workflow.proto'), {
    includeDirs: [join(process.cwd(), 'contracts/grpc')], defaults: true, enums: String,
  }));
  const legacyService = (legacy.reports as GrpcObject).Reports as ServiceClientConstructor;
  const workflowService = (workflow.scamradar as GrpcObject).reports as GrpcObject;
  const service = workflowService.v1 as GrpcObject;
  const workflowDefinition = service.ReportWorkflow as ServiceClientConstructor;
  const calls: { method: string; request: any; metadata: Metadata }[] = [];
  const record = { id: 'report-1', domain: 'example.test', description: 'Descripción privada', declaredSeller: '',
    status: 'PENDING', version: 1, createdAt: '2026-11-20T10:00:00Z', reviews: [] };
  const defaults: Record<string, handleUnaryCall<any, any>> = {
    NormalizeDomain: (call, callback) => callback(null, { normalizedDomain: call.request.domain.toLowerCase(), isValid: true }),
    CreateReport: (_call, callback) => callback(null, record), GetReport: (_call, callback) => callback(null, record),
    ListPendingReports: (_call, callback) => callback(null, { items: [record], nextPageToken: '' }),
    ReviewReport: (_call, callback) => callback(null, { ...record, status: 'VALIDATED', version: 2,
      reviews: [{ decision: 'VALIDATED', reason: 'Revisado', reviewedAt: '2026-11-21T10:00:00Z' }] }),
    ...handlers,
  };
  const server = new Server();
  const wrap = (name: string) => (call: any, callback: any) => {
    calls.push({ method: name, request: call.request, metadata: call.metadata }); defaults[name](call, callback);
  };
  server.addService(legacyService.service, { NormalizeDomain: wrap('NormalizeDomain') });
  server.addService(workflowDefinition.service, Object.fromEntries(
    ['CreateReport', 'GetReport', 'ListPendingReports', 'ReviewReport'].map((name) => [name, wrap(name)])));
  const port = await new Promise<number>((resolve, reject) => server.bindAsync('127.0.0.1:0',
    ServerCredentials.createInsecure(), (error, value) => error ? reject(error) : resolve(value)));
  return { target: `127.0.0.1:${port}`, calls, close: () => server.forceShutdown() };
}
