import pino, { type DestinationStream, type Logger, type LoggerOptions } from 'pino';
import { env } from './env.js';

export type LogLevel =
  | 'fatal'
  | 'error'
  | 'warn'
  | 'info'
  | 'debug'
  | 'trace'
  | 'silent';

export const REDACT_PATHS: string[] = [
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'password_hash',
  '*.password_hash',
  'newPassword',
  '*.newPassword',
  'currentPassword',
  '*.currentPassword',
  'token',
  '*.token',
  'tokenHash',
  '*.tokenHash',
  'token_hash',
  '*.token_hash',
  'inviteUrl',
  '*.inviteUrl',
  'invitePath',
  '*.invitePath',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'jwt',
  '*.jwt',
  'jwtSecret',
  '*.jwtSecret',
  'authorization',
  '*.authorization',
  'cookie',
  '*.cookie',
  'cookies',
  '*.cookies',
  'set-cookie',
  '*.set-cookie',
  'apiKey',
  '*.apiKey',
  'api_key',
  '*.api_key',
  'resendApiKey',
  '*.resendApiKey',
  'RESEND_API_KEY',
  '*.RESEND_API_KEY',
  'secret',
  '*.secret',
  'salt',
  '*.salt',
  'ipHashSalt',
  '*.ipHashSalt',
  'dbPassword',
  '*.dbPassword',
  'ip',
  '*.ip',
  'ipAddress',
  '*.ipAddress',
  'remoteAddress',
  '*.remoteAddress',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body.password',
  'req.body.token',
  'req.body.secret',
  'req.body.apiKey',
  'headers.authorization',
  'headers.cookie',
  'body.password',
  'body.token',
  'body.secret',
  'body.apiKey',
];

export interface CreateLoggerConfig {
  nodeEnv?: 'development' | 'test' | 'production';
  level?: LogLevel;
}

export function resolveDefaultLogLevel(
  nodeEnv: 'development' | 'test' | 'production'
): LogLevel {
  if (nodeEnv === 'development') return 'debug';
  if (nodeEnv === 'test') return 'silent';
  return 'info';
}

/**
 * Strips query parameters and fragments before logging URLs so sensitive
 * query tokens or user parameters are never persisted in logs.
 */
export function sanitizeUrlForLog(rawUrl?: string): string {
  if (!rawUrl) {
    return '/';
  }
  const withoutQuery = rawUrl.split('?')[0] ?? '/';
  const withoutHash = withoutQuery.split('#')[0] ?? '/';
  return withoutHash || '/';
}

export function createLogger(
  config: CreateLoggerConfig = {},
  destination?: DestinationStream
): Logger {
  const nodeEnv = config.nodeEnv ?? env.NODE_ENV;
  const level = config.level ?? env.LOG_LEVEL ?? resolveDefaultLogLevel(nodeEnv);

  const options: LoggerOptions = {
    level,
    base: {
      service: 'linkforge-api',
      environment: nodeEnv,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    serializers: {
      err: pino.stdSerializers.err,
    },
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
  };

  if (nodeEnv === 'development' && !destination) {
    options.transport = {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    };
  } else {
    options.formatters = {
      level: (label) => ({ level: label }),
    };
  }

  return destination ? pino(options, destination) : pino(options);
}

export const logger = createLogger();
