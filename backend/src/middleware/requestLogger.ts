import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { logger, sanitizeUrlForLog } from '../config/logger.js';

const VALID_REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function resolveRequestId(req: Request): string {
  const incoming = req.get('x-request-id')?.trim();
  if (incoming && VALID_REQUEST_ID_PATTERN.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

/**
 * Assigns a correlation request ID (X-Request-Id) and emits a single structured
 * HTTP completion log containing method, sanitized route, status, and latency.
 */
export function createRequestLogger(log: Logger = logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId = resolveRequestId(req);
    const startTimeNs = process.hrtime.bigint();
    const route = sanitizeUrlForLog(req.originalUrl || req.url);

    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const durationNs = process.hrtime.bigint() - startTimeNs;
      const responseTimeMs = Number((Number(durationNs) / 1_000_000).toFixed(2));
      const statusCode = res.statusCode;

      const payload = {
        requestId,
        method: req.method,
        route,
        statusCode,
        responseTimeMs,
      };

      if (statusCode >= 500) {
        log.error(payload, 'HTTP request failed');
      } else if (statusCode >= 400) {
        log.warn(payload, 'HTTP request completed with client error');
      } else {
        log.info(payload, 'HTTP request completed');
      }
    });

    next();
  };
}

export const requestLogger = createRequestLogger();
