import { Injectable } from '@nestjs/common';
import { PublicError } from './errors';

@Injectable()
export class RequestLimiter {
  private readonly buckets = new Map<string, { count: number; until: number }>();

  consume(key: string, limit: number, now = Date.now()): void {
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.until <= now) {
      for (const [name, candidate] of this.buckets) {
        if (candidate.until <= now) this.buckets.delete(name);
      }
      if (this.buckets.size >= 10000) throw new PublicError('RATE_LIMITED', 60);
      bucket = { count: 0, until: now + 60000 };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= limit) throw new PublicError('RATE_LIMITED', Math.ceil((bucket.until - now) / 1000));
    bucket.count += 1;
  }
}
