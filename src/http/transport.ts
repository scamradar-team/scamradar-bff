import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { AppConfig } from '../config';
import type { RequestLimiter } from '../security/request-limiter';
import { PublicError, formatPublicError } from '../security/errors';

export type InternalRequest = Request & { correlationId: string; deadline: number };

export function transportMiddleware(config: AppConfig, limiter: RequestLimiter) {
  return [
    (req: Request, res: Response, next: NextFunction) => {
      const request = req as InternalRequest;
      request.correlationId = randomUUID();
      request.deadline = Date.now() + 10000;
      res.setHeader('x-correlation-id', request.correlationId);
      res.setHeader('cache-control', 'no-store');
      res.setHeader('x-content-type-options', 'nosniff');
      next();
    },
    cors({ origin: config.allowedOrigins, credentials: false, methods: ['POST'],
      allowedHeaders: ['authorization', 'content-type'], maxAge: 600 }),
    (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'POST') { res.sendStatus(405); return; }
      try { limiter.consume(`http-ip:${req.socket.remoteAddress ?? 'unknown'}`, 120); next(); }
      catch (error) { next(error); }
    },
    express.json({ limit: '64kb', strict: true }),
  ];
}

export function transportError(error: unknown, req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return;
  const kind = (error as { type?: string })?.type;
  const publicError = error instanceof PublicError ? error : new PublicError('BAD_USER_INPUT');
  publicError.extensions.correlationId = (req as InternalRequest).correlationId;
  const status = kind === 'entity.too.large' ? 413 : publicError.extensions.code === 'RATE_LIMITED' ? 429 : 400;
  res.status(status).json({ errors: [formatPublicError(publicError)] });
}
