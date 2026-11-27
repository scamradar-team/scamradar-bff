import { join } from 'node:path';
import { Server, ServerCredentials, loadPackageDefinition, type ServiceClientConstructor,
  type UntypedServiceImplementation, type Metadata } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { analysisFixture, caseFixture } from './cases-fixtures';

export async function startCasesDouble(overrides: UntypedServiceImplementation = {}) {
  const loaded = loadPackageDefinition(loadSync(join(process.cwd(), 'contracts/grpc/cases.proto'), { keepCase: false }));
  const service = (loaded.scamradar as any).cases.v1.Cases as ServiceClientConstructor;
  const server = new Server();
  const calls: { request: unknown; metadata: Metadata }[] = [];
  const handler = (result: unknown) => (call: any, callback: any) => {
    calls.push({ request: call.request, metadata: call.metadata });
    callback(null, result);
  };
  server.addService(service.service, { ListCases: handler({ nodes: [caseFixture], pageInfo: { endCursor: 'cursor-test', hasNextPage: false } }),
    CreateCase: handler(caseFixture), GetCase: handler(caseFixture),
    GetAnalysis: handler({ found: true, analysis: analysisFixture }), ...overrides });
  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (error, value) => error ? reject(error) : resolve(value));
  });
  return { calls, target: `127.0.0.1:${port}`, close: () => server.forceShutdown() };
}
