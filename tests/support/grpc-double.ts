import { join } from 'node:path';
import { Server, ServerCredentials, loadPackageDefinition, type ServiceClientConstructor,
  type Metadata, type UntypedServiceImplementation } from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { user } from './auth-fixtures';

export interface ObservedCall { request: unknown; metadata: Metadata }
export const fixturePath = join(__dirname, '../../contracts/grpc/analysis.proto');

export async function startAccountsDouble(handlers: UntypedServiceImplementation = {}) {
  const loaded = loadPackageDefinition(loadSync(fixturePath, { keepCase: false }));
  const constructor = ((loaded.scamradar as any).analysis.v1.AccountService) as ServiceClientConstructor;
  const server = new Server();
  const calls: ObservedCall[] = [];
  const respond = (call: any, callback: any) => {
    calls.push({ request: call.request, metadata: call.metadata });
    callback(null, { ...user, fullName: 'Nombre de prueba' });
  };
  server.addService(constructor.service, { Register: respond, Authenticate: respond, GetAccount: respond, ...handlers });
  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync('127.0.0.1:0', ServerCredentials.createInsecure(), (error, assigned) => {
      if (error) reject(error); else resolve(assigned);
    });
  });
  return { calls, target: `127.0.0.1:${port}`, close: () => server.forceShutdown() };
}
