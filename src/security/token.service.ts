import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CONFIG, type AppConfig } from '../config';
import type { Account } from '../accounts/account';
import type { IdentityContext } from './identity';
import { PublicError } from './errors';

@Injectable()
export class TokenService {
  private readonly jwt: JwtService;
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {
    this.jwt = new JwtService({ secret: config.jwtSecret });
  }

  issue(account: Account) {
    const accessToken = this.jwt.sign({ role: account.role }, {
      algorithm: 'HS256', subject: account.id, jwtid: randomUUID(),
      issuer: this.config.jwtIssuer, audience: this.config.jwtAudience,
      expiresIn: this.config.jwtTtlSeconds,
    });
    const claims = this.jwt.verify(accessToken, { algorithms: ['HS256'] });
    return { accessToken, expiresAt: new Date(claims.exp * 1000).toISOString(), account };
  }

  verify(header: string | undefined, correlationId: string): IdentityContext {
    try {
      if (!header || header.length > 4096 || !/^Bearer [A-Za-z0-9_.-]+$/.test(header)) throw new Error();
      const claims = this.jwt.verify(header.slice(7), {
        algorithms: ['HS256'], issuer: this.config.jwtIssuer, audience: this.config.jwtAudience,
        maxAge: this.config.jwtTtlSeconds,
      });
      if (typeof claims.sub !== 'string' || !claims.sub.length || claims.sub.length > 128 ||
        !['USER', 'ADMIN'].includes(claims.role) || typeof claims.jti !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(claims.jti) || !Number.isInteger(claims.iat) ||
        !Number.isInteger(claims.exp) || claims.iat > Math.floor(Date.now() / 1000) ||
        claims.exp <= claims.iat || claims.exp - claims.iat > this.config.jwtTtlSeconds) throw new Error();
      return Object.freeze({ subjectId: claims.sub, role: claims.role, correlationId, authVersion: 1 });
    } catch {
      throw new PublicError('UNAUTHENTICATED');
    }
  }
}
