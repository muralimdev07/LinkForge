import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

function emptyStringToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .optional(),
    APP_BASE_URL: z.string().url().optional(),
    CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
    TRUST_PROXY: z
      .string()
      .trim()
      .default('false')
      .refine(
        (value) => value.toLowerCase() !== 'true',
        'TRUST_PROXY cannot be "true" (arbitrary proxy trust is unsafe). Use "false", "0", a hop count (e.g. "1"), "loopback", or an explicit IP/CIDR.'
      ),
    AUTH_LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    AUTH_REGISTER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    INVITE_RESEND_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
    RESEND_API_KEY: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().min(1).optional()
    ),
    EMAIL_FROM: z.preprocess(
      emptyStringToUndefined,
      z.string().trim().email('EMAIL_FROM must be a valid email address').optional()
    ),
    EMAIL_FROM_NAME: z
      .preprocess(
        emptyStringToUndefined,
        z.string().trim().min(1).max(100).optional()
      )
      .default('LinkForge'),
    DB_HOST: z.string().min(1).default('localhost'),
    DB_PORT: z.coerce.number().int().positive().default(3306),
    DB_USER: z.string().min(1).default('root'),
    DB_PASSWORD: z.string().default(''),
    DB_NAME: z.string().min(1).default('linkforge_db'),
    DB_CONNECTION_LIMIT: z.coerce.number().int().positive().default(10),
    JWT_SECRET: z
      .string()
      .min(32, 'JWT_SECRET must be configured with at least 32 characters'),
    JWT_EXPIRES_IN: z.string().min(1).default('1d'),
    IP_HASH_SALT: z
      .string()
      .min(32, 'IP_HASH_SALT must be configured with at least 32 characters'),
  })
  .superRefine((data, ctx) => {
    if (
      data.RESEND_API_KEY &&
      data.RESEND_API_KEY !== 're_replace_with_your_resend_api_key' &&
      !data.EMAIL_FROM
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EMAIL_FROM'],
        message: 'EMAIL_FROM is required when RESEND_API_KEY is configured',
      });
    }
  });

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment configuration:', parsedEnv.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsedEnv.data;

export const appBaseUrl = (env.APP_BASE_URL ?? `http://localhost:${env.PORT}`).replace(
  /\/+$/,
  ''
);

export const corsOrigins: string[] = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const frontendBaseUrl = (corsOrigins[0] ?? 'http://localhost:5173').replace(
  /\/+$/,
  ''
);

/**
 * Resolves Express 'trust proxy' setting safely.
 * Defaults to false (direct connections). Never returns permissive boolean true.
 */
export function parseTrustProxySetting(value: string): false | number | string {
  const normalized = value.trim();
  const lower = normalized.toLowerCase();

  if (lower === '' || lower === 'false' || lower === '0') {
    return false;
  }

  if (/^\d+$/.test(normalized)) {
    return Number(normalized);
  }

  return normalized;
}

export const trustProxySetting = parseTrustProxySetting(env.TRUST_PROXY);
