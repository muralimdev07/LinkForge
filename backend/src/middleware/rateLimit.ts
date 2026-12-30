import type { Response } from 'express';
import { MemoryStore, rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const AUTH_WINDOW_MS = 15 * 60 * 1000;
const inviteResendStore = new MemoryStore();

function createAuthRateLimiter(maxRequests: number, actionLabel: string) {
  return rateLimit({
    windowMs: AUTH_WINDOW_MS,
    limit: maxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          message: `Too many ${actionLabel} attempts. Please try again later.`,
          code: 'RATE_LIMIT_EXCEEDED',
        },
      });
    },
  });
}

export const loginRateLimiter = createAuthRateLimiter(
  env.AUTH_LOGIN_RATE_LIMIT_MAX,
  'login'
);

export const registerRateLimiter = createAuthRateLimiter(
  env.AUTH_REGISTER_RATE_LIMIT_MAX,
  'registration'
);

export const inviteResendRateLimiter = rateLimit({
  windowMs: AUTH_WINDOW_MS,
  limit: env.INVITE_RESEND_RATE_LIMIT_MAX,
  store: inviteResendStore,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (_req, res: Response) => {
    const tenant = res.locals.tenant as
      | { userId?: number; workspaceId?: number }
      | undefined;
    if (tenant?.userId && tenant?.workspaceId) {
      return `invite-resend:u:${tenant.userId}:ws:${tenant.workspaceId}`;
    }
    return 'invite-resend:unscoped';
  },
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        message: 'Too many invitation email resend requests. Please try again later.',
        code: 'RATE_LIMIT_EXCEEDED',
      },
    });
  },
});

export async function resetInviteResendRateLimiterForTesting(): Promise<void> {
  if (env.NODE_ENV !== 'test') {
    return;
  }
  await inviteResendStore.resetAll();
}
