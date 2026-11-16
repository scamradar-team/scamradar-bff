import type { Account } from '../accounts/account';

export interface IdentityContext {
  readonly subjectId: string;
  readonly role: 'USER' | 'ADMIN';
  readonly correlationId: string;
  readonly authVersion: 1;
}

export interface CallContext { correlationId: string; deadline: number }
export interface RequestContext extends CallContext {
  ip: string;
  authorization?: string;
  identity?: IdentityContext;
  currentAccount?: Account;
}
