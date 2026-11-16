import { PublicError } from '../security/errors';
import type { CreateCaseInput } from './types';

export function validateCaseId(value: unknown): string {
  if (typeof value !== 'string' || !value.length || value.length > 128) throw new PublicError('BAD_USER_INPUT');
  return value;
}
export function validateCaseInput(value: unknown): CreateCaseInput {
  const input = value as Partial<CreateCaseInput> | null;
  if (!input || Object.keys(input).some((key) => !['offerText', 'offerUrl', 'declaredSeller'].includes(key)) ||
    typeof input.offerText !== 'string' || typeof input.declaredSeller !== 'string') throw new PublicError('BAD_USER_INPUT');
  const offerText = input.offerText.trim();
  const declaredSeller = input.declaredSeller.trim();
  if (!offerText || offerText.length > 10000 || !declaredSeller || declaredSeller.length > 200) {
    throw new PublicError('BAD_USER_INPUT');
  }
  if (input.offerUrl === undefined || input.offerUrl === null) return { offerText, declaredSeller };
  if (typeof input.offerUrl !== 'string') throw new PublicError('BAD_USER_INPUT');
  const offerUrl = input.offerUrl.trim();
  try {
    const parsed = new URL(offerUrl);
    if (!offerUrl || offerUrl.length > 2048 || /[\s\u0000-\u001f]/u.test(offerUrl) ||
      !['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
  } catch { throw new PublicError('BAD_USER_INPUT'); }
  return { offerText, declaredSeller, offerUrl };
}
