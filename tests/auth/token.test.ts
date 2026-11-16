import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { JwtService } from '@nestjs/jwt';
import { TokenService } from '../../src/security/token.service';
import { testConfig, user, requestContext } from '../support/auth-fixtures';

const config = testConfig();
const tokens = new TokenService(config);
afterEach(() => { jest.useRealTimers(); });

describe('JWT de acceso', () => {
  test('emite identidad mínima, firma y fecha de expiración coherentes', () => {
    const result = tokens.issue(user);
    const correlationId = requestContext().correlationId;
    expect(tokens.verify(`Bearer ${result.accessToken}`, correlationId)).toEqual({
      subjectId: user.id, role: 'USER', correlationId, authVersion: 1,
    });
    const claims = new JwtService().decode(result.accessToken);
    expect(claims.exp - claims.iat).toBe(900);
    expect(result.expiresAt).toBe(new Date(claims.exp * 1000).toISOString());
    expect(claims).not.toHaveProperty('email');
    expect(claims).not.toHaveProperty('password');
  });
  test('rechaza expiración y firmas de otro emisor', () => {
    jest.useFakeTimers();
    const result = tokens.issue(user);
    jest.advanceTimersByTime(900000);
    expect(() => tokens.verify(`Bearer ${result.accessToken}`, 'test')).toThrow('sesión');
    const other = new TokenService(testConfig({ jwtSecret: 'otro-secreto-ficticio-de-pruebas-12345678' }));
    expect(() => tokens.verify(`Bearer ${other.issue(user).accessToken}`, 'test')).toThrow('sesión');
  });
  test.each([undefined, '', 'Bearer token-falso', 'Basic token', `Bearer ${'x'.repeat(4100)}`])
    ('rechaza cabecera ausente o malformada', (header) => {
      expect(() => tokens.verify(header, 'test')).toThrow('sesión');
    });
  test.each([
    { iss: 'ajeno' }, { aud: 'ajeno' }, { role: 'analyst' }, { sub: '' }, { sub: 'x'.repeat(129) },
    { jti: '' }, { iat: undefined }, { exp: undefined }, { nbf: 9999999999 },
    { iat: 9999999999 }, { exp: 9999999999 }, { exp: 1 },
  ])('rechaza claims no admitidos %j', (changes) => {
    const now = Math.floor(Date.now() / 1000);
    const claims: Record<string, unknown> = { sub: user.id, role: 'USER', jti: requestContext().correlationId,
      iss: config.jwtIssuer, aud: config.jwtAudience, iat: now, exp: now + 900, ...changes };
    for (const key of Object.keys(claims)) if (claims[key] === undefined) delete claims[key];
    const signed = new JwtService().sign(claims, { secret: config.jwtSecret, algorithm: 'HS256',
      ...(Object.hasOwn(changes, 'iat') && changes.iat === undefined ? { noTimestamp: true } : {}),
    });
    expect(() => tokens.verify(`Bearer ${signed}`, 'test')).toThrow('sesión');
  });
  test('rechaza otro algoritmo incluso con la misma clave', () => {
    const signed = new JwtService().sign({ role: 'USER' }, { secret: config.jwtSecret, algorithm: 'HS384' });
    expect(() => tokens.verify(`Bearer ${signed}`, 'test')).toThrow('sesión');
  });
});
