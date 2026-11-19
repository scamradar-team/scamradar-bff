import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { PublicError } from '../security/errors';

export interface Page { first: number; after?: string }
export function validatePage(value: unknown): Page {
  const input = (value ?? {}) as Partial<Page>;
  const first = input.first ?? 20;
  if (typeof input !== 'object' || !Number.isInteger(first) || first < 1 || first > 100 ||
    (input.after !== undefined && input.after !== null &&
      (typeof input.after !== 'string' || !input.after || input.after.length > 512))) {
    throw new PublicError('BAD_USER_INPUT');
  }
  return { first, after: input.after ?? undefined };
}
export class ReportCursor {
  constructor(private readonly secret: string) {}
  encode(offset: number, subject: string, domain: string): string {
    const data = Buffer.from(JSON.stringify({ v: 1, offset, scope: this.scope(subject, domain) })).toString('base64url');
    return `${data}.${this.sign(data)}`;
  }
  decode(cursor: string | undefined, subject: string, domain: string): number {
    if (!cursor) return 0;
    try {
      const [data, signature, extra] = cursor.split('.');
      const expected = Buffer.from(this.sign(data));
      const received = Buffer.from(signature ?? '');
      if (extra !== undefined || expected.length !== received.length || !timingSafeEqual(expected, received)) throw new Error();
      const value = JSON.parse(Buffer.from(data, 'base64url').toString());
      if (value.v !== 1 || value.scope !== this.scope(subject, domain) ||
        !Number.isInteger(value.offset) || value.offset < 0 || value.offset > 2147483647) throw new Error();
      return value.offset;
    } catch { throw new PublicError('BAD_USER_INPUT'); }
  }
  private scope(subject: string, domain: string): string {
    return createHash('sha256').update(JSON.stringify([subject, domain])).digest('base64url');
  }
  private sign(value: string): string {
    return createHmac('sha256', this.secret).update(`domainReports:v1:${value}`).digest('base64url');
  }
}
