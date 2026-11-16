import type { Account } from './account';
import type { CallContext, IdentityContext } from '../security/identity';
import { PublicError } from '../security/errors';

export const ACCOUNTS_GATEWAY = Symbol('ACCOUNTS_GATEWAY');
export interface Credentials { email: string; password: string }
export interface AccountsGateway {
  register(input: Credentials, context: CallContext): Promise<Account>;
  authenticate(input: Credentials, context: CallContext): Promise<Account>;
  getAccount(identity: IdentityContext, context: CallContext): Promise<Account>;
  close?(): void;
}

export class UnavailableAccountsGateway implements AccountsGateway {
  async register(): Promise<Account> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async authenticate(): Promise<Account> { throw new PublicError('SERVICE_UNAVAILABLE'); }
  async getAccount(): Promise<Account> { throw new PublicError('SERVICE_UNAVAILABLE'); }
}
