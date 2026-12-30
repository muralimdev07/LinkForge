import type { CookieOptions, Response } from 'express';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { env } from './env.js';
import type { AuthJwtPayload } from '../types/auth.types.js';
import { AppError } from '../utils/appError.js';
import { AUTH_COOKIE_NAME, parseDurationToMs } from '../utils/cookies.js';

export const jwtConfig = {
  expiresIn: env.JWT_EXPIRES_IN as NonNullable<SignOptions['expiresIn']>,
  algorithm: 'HS256' as const,
  cookieMaxAgeMs: parseDurationToMs(env.JWT_EXPIRES_IN),
};

/**
 * Retrieves and validates the JWT signing secret from environment configuration.
 */
export function getJwtSecret(): string {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    throw new AppError(
      'JWT_SECRET must be configured with at least 32 characters',
      500,
      'JWT_NOT_CONFIGURED'
    );
  }

  return env.JWT_SECRET;
}

export function getAuthCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: jwtConfig.cookieMaxAgeMs,
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });
}

export function signAuthToken(payload: AuthJwtPayload): string {
  return jwt.sign({ email: payload.email }, getJwtSecret(), {
    subject: String(payload.userId),
    algorithm: jwtConfig.algorithm,
    expiresIn: jwtConfig.expiresIn,
  });
}

export function verifyAuthToken(token: string): AuthJwtPayload {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: [jwtConfig.algorithm],
    }) as JwtPayload | string;

    if (
      typeof decoded === 'string' ||
      !decoded ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.email !== 'string'
    ) {
      throw new AppError('Invalid authentication token', 401, 'INVALID_TOKEN');
    }

    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new AppError('Invalid authentication token', 401, 'INVALID_TOKEN');
    }

    return {
      userId,
      email: decoded.email,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError('Authentication token has expired', 401, 'TOKEN_EXPIRED');
    }
    throw new AppError('Invalid authentication token', 401, 'INVALID_TOKEN');
  }
}
