import { join } from 'node:path';
import { Server, ServerCredentials, loadPackageDefinition, type GrpcObject,
  type ServiceClientConstructor, type handleUnaryCall, type Metadata } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';

export async function startReportsDouble(handlers: Record<string, handleUnaryCall<any, any>> = {}) {
  const loaded = loadPackageDefinition(loadSync(join(process.cwd(), 'contracts/grpc/reports.proto'), { defaults: true, enums: String }));
  const service = (loaded.reports as GrpcObject).Reports as ServiceClientConstructor;
  const calls: { method: string; request: any; metadata: Metadata }[] = [];
  const record = { reportId: 'report-test', normalizedDomain: 'example.test', reviewStatus: 'PENDING',
    createdAt: '2026-11-19T12:00:00Z', title: 'dato privado', description: 'dato privado' };
  const server = new Server();
  const implementation: Record<string, handleUnaryCall<any, any>> = {
    NormalizeDomain: (_call, callback) => callback(null, { normalizedDomain: 'example.test', isValid: true }),
    ListReportHistory: (_call, callback) => callback(null, { items: [record], nextPageToken: '' }),
    ...handlers,
  };
  server.addService(service.service, Object.fromEntries(Object.entries(implementation).map(([method, handler]) =>
    [method, (call: any, callback: any) => { calls.push({ method, request: call.request, metadata: call.metadata }); handler(call, callback); }])));
  const port = await new Promise<number>((resolve, reject) => server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(),
    (error, value) => error ? reject(error) : resolve(value)));
  return { target: `127.0.0.1:${port}`, calls, close: () => server.forceShutdown() };
}
