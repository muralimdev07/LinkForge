import { PassThrough } from 'node:stream';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import * as databaseConfig from '../../src/config/database.js';
import {
  createLogger,
  logger,
  resolveDefaultLogLevel,
  sanitizeUrlForLog,
} from '../../src/config/logger.js';
import { createRequestLogger } from '../../src/middleware/requestLogger.js';
import {
  closeTestDatabase,
  ensureTestDatabaseSchema,
} from '../helpers/testDb.js';

function createMemoryLogSink(): {
  stream: PassThrough;
  readEntries: () => Array<Record<string, unknown>>;
} {
  const stream = new PassThrough();
  const chunks: string[] = [];
  stream.on('data', (chunk: Buffer) => {
    chunks.push(chunk.toString('utf8'));
  });

  return {
    stream,
    readEntries: () =>
      chunks
        .join('')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('Structured Logging & Redaction (Pino)', () => {
  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('resolves environment log levels and sanitizes URLs', () => {
    expect(resolveDefaultLogLevel('development')).toBe('debug');
    expect(resolveDefaultLogLevel('production')).toBe('info');
    expect(resolveDefaultLogLevel('test')).toBe('silent');

    expect(sanitizeUrlForLog('/api/links?token=abc123&email=user@example.com#frag')).toBe(
      '/api/links'
    );
    expect(sanitizeUrlForLog(undefined)).toBe('/');
  });

  it('outputs structured JSON and redacts passwords, tokens, cookies, API keys, and IPs', () => {
    const sink = createMemoryLogSink();
    const testLog = createLogger(
      { nodeEnv: 'production', level: 'debug' },
      sink.stream
    );

    testLog.info(
      {
        password: 'plain-password-1',
        token: 'jwt-token-secret',
        jwt: 'raw-jwt-value',
        apiKey: 'lf_live_123456',
        secret: 'top-secret-value',
        ip: '203.0.113.5',
        ipAddress: '198.51.100.7',
        headers: {
          authorization: 'Bearer abc.def.ghi',
          cookie: 'linkforge_token=super-secret-cookie',
        },
        body: {
          password: 'nested-password-2',
          token: 'nested-token-2',
          apiKey: 'nested-key-2',
        },
        safeField: 'visible-value',
      },
      'Redaction verification event'
    );

    const entries = sink.readEntries();
    expect(entries).toHaveLength(1);

    const entry = entries[0]!;
    const rawLine = JSON.stringify(entry);

    expect(entry.level).toBe('info');
    expect(entry.service).toBe('linkforge-api');
    expect(entry.environment).toBe('production');
    expect(entry.safeField).toBe('visible-value');

    expect(entry.password).toBe('[REDACTED]');
    expect(entry.token).toBe('[REDACTED]');
    expect(entry.jwt).toBe('[REDACTED]');
    expect(entry.apiKey).toBe('[REDACTED]');
    expect(entry.secret).toBe('[REDACTED]');
    expect(entry.ip).toBe('[REDACTED]');
    expect(entry.ipAddress).toBe('[REDACTED]');

    expect((entry.headers as Record<string, unknown>).authorization).toBe('[REDACTED]');
    expect((entry.headers as Record<string, unknown>).cookie).toBe('[REDACTED]');
    expect((entry.body as Record<string, unknown>).password).toBe('[REDACTED]');
    expect((entry.body as Record<string, unknown>).token).toBe('[REDACTED]');
    expect((entry.body as Record<string, unknown>).apiKey).toBe('[REDACTED]');

    for (const leaked of [
      'plain-password-1',
      'jwt-token-secret',
      'raw-jwt-value',
      'lf_live_123456',
      'top-secret-value',
      '203.0.113.5',
      '198.51.100.7',
      'Bearer abc.def.ghi',
      'super-secret-cookie',
      'nested-password-2',
    ]) {
      expect(rawLine).not.toContain(leaked);
    }
  });

  it('logs HTTP method, sanitized route, statusCode, responseTimeMs, and requestId', async () => {
    const sink = createMemoryLogSink();
    const testLog = createLogger(
      { nodeEnv: 'production', level: 'debug' },
      sink.stream
    );

    const miniApp = express();
    miniApp.use(createRequestLogger(testLog));
    miniApp.get('/ok', (_req, res) => {
      res.status(200).json({ ok: true });
    });
    miniApp.get('/client-err', (_req, res) => {
      res.status(400).json({ error: 'bad' });
    });
    miniApp.get('/server-err', (_req, res) => {
      res.status(500).json({ error: 'boom' });
    });

    const res1 = await request(miniApp)
      .get('/ok?secret=should_not_appear')
      .expect(200);
    expect(res1.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );

    const res2 = await request(miniApp)
      .get('/client-err')
      .set('X-Request-Id', 'custom-corr-id-42')
      .expect(400);
    expect(res2.headers['x-request-id']).toBe('custom-corr-id-42');

    const res3 = await request(miniApp)
      .get('/server-err')
      .set('X-Request-Id', 'invalid id with spaces!')
      .expect(500);
    expect(res3.headers['x-request-id']).not.toBe('invalid id with spaces!');

    const entries = sink.readEntries();
    expect(entries).toHaveLength(3);

    expect(entries[0]?.level).toBe('info');
    expect(entries[0]?.method).toBe('GET');
    expect(entries[0]?.route).toBe('/ok');
    expect(entries[0]?.statusCode).toBe(200);
    expect(entries[0]?.requestId).toBe(res1.headers['x-request-id']);
    expect(typeof entries[0]?.responseTimeMs).toBe('number');
    expect(JSON.stringify(entries[0])).not.toContain('should_not_appear');

    expect(entries[1]?.level).toBe('warn');
    expect(entries[1]?.requestId).toBe('custom-corr-id-42');

    expect(entries[2]?.level).toBe('error');
    expect(entries[2]?.statusCode).toBe(500);
  });

  it('correlates requestId in structured errorHandler logs without breaking API responses', async () => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});

    try {
      const notFoundRes = await request(app)
        .get('/api/missing-route?token=hidden')
        .set('X-Request-Id', 'trace-404-test')
        .expect(404);

      expect(notFoundRes.headers['x-request-id']).toBe('trace-404-test');
      expect(notFoundRes.body.error.code).toBe('ROUTE_NOT_FOUND');

      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          requestId: 'trace-404-test',
          method: 'GET',
          route: '/api/missing-route',
          statusCode: 404,
          errorCode: 'ROUTE_NOT_FOUND',
        }),
        'Route not found: GET /api/missing-route'
      );

      const dbSpy = vi
        .spyOn(databaseConfig, 'testDatabaseConnection')
        .mockRejectedValueOnce(new Error('Simulated unexpected failure'));

      try {
        const errRes = await request(app)
          .get('/api/health')
          .set('X-Request-Id', 'trace-500-test')
          .expect(500);

        expect(errRes.headers['x-request-id']).toBe('trace-500-test');
        expect(errRes.body.error.code).toBe('INTERNAL_SERVER_ERROR');
        expect(errorSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            requestId: 'trace-500-test',
            method: 'GET',
            route: '/api/health',
            statusCode: 500,
            errorCode: 'INTERNAL_SERVER_ERROR',
          }),
          'Unhandled internal server error'
        );
      } finally {
        dbSpy.mockRestore();
      }
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
