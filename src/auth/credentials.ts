import { PublicError } from '../security/errors';
import type { Credentials } from '../accounts/accounts.gateway';

export function validateCredentials(value: unknown, registration: boolean): Credentials {
  const input = value as Partial<Credentials> | null;
  if (!input || Object.keys(input).some((key) => !['email', 'password'].includes(key)) ||
    typeof input.email !== 'string' || typeof input.password !== 'string') throw new PublicError('BAD_USER_INPUT');
  const email = input.email.trim().toLowerCase();
  if (!email.length || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    input.password.length < (registration ? 12 : 1) || input.password.length > 128) {
    throw new PublicError('BAD_USER_INPUT');
  }
  return { email, password: input.password };
}
