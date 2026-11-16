import { Injectable } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { PublicError } from './errors';
import type { RequestContext } from './identity';
import { RequestLimiter } from './request-limiter';
import { TokenService } from './token.service';

export type AccessLevel = 'PUBLIC' | 'AUTHENTICATED' | 'ADMIN';

@Injectable()
export class AccessGuard {
  constructor(private readonly tokens: TokenService, private readonly auth: AuthService,
    private readonly limiter: RequestLimiter) {}

  async authorize(level: AccessLevel, context: RequestContext): Promise<void> {
    if (Date.now() >= context.deadline) throw new PublicError('TIMEOUT');
    if (level === 'PUBLIC') {
      this.limiter.consume(`access-ip:${context.ip}`, 5);
      return;
    }
    context.identity ??= this.tokens.verify(context.authorization, context.correlationId);
    this.limiter.consume(`private:${context.identity.subjectId}`, 120);
    if (level === 'ADMIN') {
      if (context.identity.role !== 'ADMIN') throw new PublicError('FORBIDDEN');
      const account = await this.auth.currentAccount(context);
      if (account.role !== 'ADMIN') throw new PublicError('FORBIDDEN');
    }
  }
}
