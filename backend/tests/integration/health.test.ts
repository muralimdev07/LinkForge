import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import * as databaseConfig from '../../src/config/database.js';
import { parseTrustProxySetting } from '../../src/config/env.js';
import {
  closeTestDatabase,
  ensureTestDatabaseSchema,
} from '../helpers/testDb.js';

describe('Health, Security Headers & Proxy Config Integration', () => {
  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('GET /api/health reports connected test database and Helmet security headers', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-powered-by']).toBeUndefined();

    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.environment).toBe('test');
    expect(res.body.data.database.status).toBe('connected');
    expect(res.body.data.database.name).toBe('linkforge_test_db');
  });

  it('configures safe trust proxy defaults and parsing', () => {
    expect(app.get('trust proxy')).toBe(false);
    expect(parseTrustProxySetting('false')).toBe(false);
    expect(parseTrustProxySetting('0')).toBe(false);
    expect(parseTrustProxySetting('1')).toBe(1);
    expect(parseTrustProxySetting('loopback')).toBe('loopback');
  });

  it('returns 503 with degraded status when database is unavailable', async () => {
    const spy = vi
      .spyOn(databaseConfig, 'testDatabaseConnection')
      .mockResolvedValueOnce({
        connected: false,
        database: 'linkforge_test_db',
        message: 'Simulated database outage',
      });

    try {
      const res = await request(app).get('/api/health').expect(503);

      expect(res.body.success).toBe(false);
      expect(res.body.data.status).toBe('degraded');
      expect(res.body.data.database.status).toBe('disconnected');
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
    } finally {
      spy.mockRestore();
    }
  });

  it('returns 404 JSON for unknown API routes', async () => {
    const res = await request(app).get('/api/does-not-exist').expect(404);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
