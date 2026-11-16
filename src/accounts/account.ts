import { PublicError } from '../security/errors';

export interface Account { id: string; email: string; role: 'USER' | 'ADMIN' }

export function readAccount(value: unknown): Account {
  const item = value as Partial<Account> | null;
  if (!item || typeof item.id !== 'string' || !item.id.length || item.id.length > 128 ||
    typeof item.email !== 'string' || !item.email.length || item.email.length > 254 ||
    (item.role !== 'USER' && item.role !== 'ADMIN')) throw new PublicError('SERVICE_UNAVAILABLE');
  return { id: item.id, email: item.email, role: item.role };
}
