import { Inject, Injectable } from '@nestjs/common';
import { ACCOUNTS_GATEWAY, type AccountsGateway } from '../accounts/accounts.gateway';
import { readAccount } from '../accounts/account';
import { TokenService } from '../security/token.service';
import { RequestLimiter } from '../security/request-limiter';
import { PublicError } from '../security/errors';
import type { RequestContext } from '../security/identity';
import { validateCredentials } from './credentials';

@Injectable()
export class AuthService {
  constructor(
    @Inject(ACCOUNTS_GATEWAY) private readonly accounts: AccountsGateway,
    private readonly tokens: TokenService,
    private readonly limiter: RequestLimiter,
  ) {}

  async access(input: unknown, registration: boolean, context: RequestContext) {
    const credentials = validateCredentials(input, registration);
    this.limiter.consume(`access-account:${credentials.email}`, 5);
    const account = readAccount(await (registration
      ? this.accounts.register(credentials, context) : this.accounts.authenticate(credentials, context)));
    if (registration && account.role !== 'USER') throw new PublicError('REGISTRATION_REJECTED');
    return this.tokens.issue(account);
  }

  async currentAccount(context: RequestContext) {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    if (!context.currentAccount) {
      const account = readAccount(await this.accounts.getAccount(context.identity, context));
      if (account.id !== context.identity.subjectId) throw new PublicError('NOT_FOUND');
      context.currentAccount = account;
    }
    return context.currentAccount;
  }
}
