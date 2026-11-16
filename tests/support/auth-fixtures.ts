import 'reflect-metadata';
import { jest } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { loadConfig, type AppConfig } from '../../src/config';
import type { AccountsGateway, Credentials } from '../../src/accounts/accounts.gateway';
import type { Account } from '../../src/accounts/account';
import type { RequestContext } from '../../src/security/identity';

export const user: Account = { id: 'user-1', email: 'usuario@example.test', role: 'USER' };
export const admin: Account = { id: 'admin-1', email: 'admin@example.test', role: 'ADMIN' };
export const credentials: Credentials = { email: user.email, password: 'ClaveFicticia123!' };

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return { ...loadConfig({ JWT_SECRET: 'secreto-ficticio-exclusivo-de-pruebas-123456' }), ...overrides };
}
export function requestContext(overrides: Partial<RequestContext> = {}): RequestContext {
  return { correlationId: randomUUID(), deadline: Date.now() + 10000, ip: '127.0.0.1', ...overrides };
}
export function fakeAccounts() {
  return {
    register: jest.fn<AccountsGateway['register']>().mockResolvedValue(user),
    authenticate: jest.fn<AccountsGateway['authenticate']>().mockResolvedValue(user),
    getAccount: jest.fn<AccountsGateway['getAccount']>().mockResolvedValue(user),
    close: jest.fn<() => void>(),
  };
}
