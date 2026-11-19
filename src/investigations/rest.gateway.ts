import type { RestEndpoint } from '../connections/config';
import { PublicError, type PublicCode } from '../security/errors';
import type { RequestContext } from '../security/identity';
import { mapInvestigation, type InvestigationInput, type Investigation } from './validation';

export interface InvestigatorGateway {
  submit(input: InvestigationInput, retry: boolean, context: RequestContext): Promise<Investigation>;
}
export class UnavailableInvestigatorGateway implements InvestigatorGateway {
  async submit(): Promise<Investigation> { throw new PublicError('SERVICE_UNAVAILABLE'); }
}
export class RestInvestigatorGateway implements InvestigatorGateway {
  constructor(private readonly endpoint: RestEndpoint, private readonly fetcher: typeof fetch = fetch) {}
  async submit(input: InvestigationInput, retry: boolean, context: RequestContext): Promise<Investigation> {
    if (!context.identity) throw new PublicError('UNAUTHENTICATED');
    const remaining = Math.min(5000, context.deadline - Date.now());
    if (remaining <= 0) throw new PublicError('TIMEOUT');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    try {
      const response = await this.fetcher(`${this.endpoint.url}/v1/investigations${retry ? `/${encodeURIComponent(input.id)}/retry` : ''}`, {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { authorization: `Bearer ${this.endpoint.token}`, 'content-type': 'application/json',
          'x-correlation-id': context.correlationId },
        body: JSON.stringify({ ...(retry ? {} : { caseId: input.id }), idempotencyKey: input.idempotencyKey, identity: context.identity }),
      });
      if (response.status !== 202) {
        const codes: Record<number, PublicCode> = { 400: 'BAD_USER_INPUT', 401: 'SERVICE_UNAVAILABLE',
          403: 'NOT_FOUND', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'RATE_LIMITED',
          502: 'SERVICE_UNAVAILABLE', 503: 'SERVICE_UNAVAILABLE', 504: 'TIMEOUT' };
        await response.body?.cancel();
        throw new PublicError(codes[response.status] ?? 'INTERNAL_ERROR');
      }
      if (!response.headers.get('content-type')?.includes('application/json')) throw new PublicError('SERVICE_UNAVAILABLE');
      const reader = response.body?.getReader();
      if (!reader) throw new PublicError('SERVICE_UNAVAILABLE');
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > 65536) { await reader.cancel(); throw new PublicError('SERVICE_UNAVAILABLE'); }
        chunks.push(chunk.value);
      }
      const result = mapInvestigation(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (retry ? result.id !== input.id : result.caseId !== input.id) throw new PublicError('SERVICE_UNAVAILABLE');
      return result;
    } catch (error) {
      if (error instanceof PublicError) throw error;
      if (controller.signal.aborted) throw new PublicError('TIMEOUT');
      throw new PublicError('SERVICE_UNAVAILABLE');
    } finally { clearTimeout(timer); }
  }
}
