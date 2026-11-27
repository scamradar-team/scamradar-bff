import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { PublicError } from '../security/errors';

export class WorkflowCursor {
  constructor(private readonly secret: string) {}
  encode(offset: number, subject: string): string {
    const data = Buffer.from(JSON.stringify({ v: 1, offset, scope: this.scope(subject) })).toString('base64url');
    return `${data}.${createHmac('sha256', this.secret).update(`pendingReports:v1:${data}`).digest('base64url')}`;
  }
  decode(cursor: string | undefined, subject: string): number {
    if (!cursor) return 0;
    try {
      const [data, signature, extra] = cursor.split('.');
      const expected = Buffer.from(createHmac('sha256', this.secret).update(`pendingReports:v1:${data}`).digest('base64url'));
      const received = Buffer.from(signature ?? '');
      if (extra !== undefined || expected.length !== received.length || !timingSafeEqual(expected, received)) throw new Error();
      const value = JSON.parse(Buffer.from(data, 'base64url').toString());
      if (value.v !== 1 || value.scope !== this.scope(subject) || !Number.isInteger(value.offset) ||
        value.offset < 0 || value.offset > 2147483647) throw new Error();
      return value.offset;
    } catch { throw new PublicError('BAD_USER_INPUT'); }
  }
  private scope(subject: string): string {
    return createHash('sha256').update(JSON.stringify(['pendingReports', subject])).digest('base64url');
  }
}
