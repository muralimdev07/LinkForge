import type { NextFunction, Request, Response } from 'express';
import { corsOrigins } from '../config/env.js';
import { AppError } from '../utils/appError.js';
import { AUTH_COOKIE_NAME, parseCookies } from '../utils/cookies.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOrigin(urlValue: string): string | null {
  try {
    return new URL(urlValue).origin;
  } catch {
    return null;
  }
}

/**
 * Mitigates CSRF on state-changing requests by verifying Origin / Referer
 * against the CORS origin allowlist and blocking cross-site Sec-Fetch-Site.
 * Cookie-authenticated requests with no Origin, Referer, or same-origin
 * Sec-Fetch-Site are rejected.
 */
export function validateCsrfOrigin(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const secFetchSite = req.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    next(
      new AppError(
        'Cross-site state-changing requests are not permitted',
        403,
        'CSRF_ORIGIN_DENIED'
      )
    );
    return;
  }

  const originHeader = req.get('origin');
  if (originHeader) {
    if (!corsOrigins.includes(originHeader)) {
      next(
        new AppError(
          'Request origin is not permitted',
          403,
          'CSRF_ORIGIN_DENIED'
        )
      );
      return;
    }
    next();
    return;
  }

  const refererHeader = req.get('referer');
  if (refererHeader) {
    const refererOrigin = extractOrigin(refererHeader);
    if (!refererOrigin || !corsOrigins.includes(refererOrigin)) {
      next(
        new AppError(
          'Request referer origin is not permitted',
          403,
          'CSRF_ORIGIN_DENIED'
        )
      );
      return;
    }
    next();
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  const hasAuthCookie = Boolean(cookies[AUTH_COOKIE_NAME]);

  if (hasAuthCookie && secFetchSite !== 'same-origin') {
    next(
      new AppError(
        'Origin or Referer header is required for cookie-authenticated requests',
        403,
        'CSRF_ORIGIN_DENIED'
      )
    );
    return;
  }

  next();
}
