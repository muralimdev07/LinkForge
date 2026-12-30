import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import {
  registerTestAccount,
  TEST_FRONTEND_ORIGIN,
} from '../helpers/testApp.js';
import {
  closeTestDatabase,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from '../helpers/testDb.js';

describe('Authentication & CSRF Integration', () => {
  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('registers a new user, creates owner workspace, sets HttpOnly cookie, and hides secrets', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        fullName: 'Alice Founder',
        email: 'alice@company.test',
        password: 'StrongPassword123',
        workspaceName: 'Alice Corp',
      })
      .expect(201);

    const setCookies = res.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookies).toBeDefined();
    const authCookie = setCookies?.find((c) => c.startsWith('linkforge_token='));
    expect(authCookie).toBeDefined();
    expect(authCookie).toContain('HttpOnly');
    expect(authCookie).toContain('SameSite=Lax');

    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('alice@company.test');
    expect(res.body.data.user.password_hash).toBeUndefined();
    expect(res.body.data.token).toBeUndefined();
    expect(res.body.data.workspaces).toHaveLength(1);
    expect(res.body.data.workspaces[0].role).toBe('owner');
  });

  it('rejects duplicate email registration with 409 and weak passwords with 400', async () => {
    await registerTestAccount({
      fullName: 'Alice Founder',
      email: 'alice@company.test',
      password: 'StrongPassword123',
    });

    const dupRes = await request(app)
      .post('/api/auth/register')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        fullName: 'Alice Two',
        email: 'alice@company.test',
        password: 'StrongPassword123',
      })
      .expect(409);

    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const weakRes = await request(app)
      .post('/api/auth/register')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        fullName: 'Weak User',
        email: 'weak@company.test',
        password: 'weak',
      })
      .expect(400);

    expect(weakRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('hydrates /api/auth/me when authenticated, logs out, and logs back in', async () => {
    await request(app).get('/api/auth/me').expect(401);

    const { agent, userId } = await registerTestAccount({
      fullName: 'Bob Member',
      email: 'bob@company.test',
      password: 'BobPassword123',
    });

    const meRes = await agent.get('/api/auth/me').expect(200);
    expect(meRes.body.data.user.id).toBe(userId);

    const logoutRes = await agent
      .post('/api/auth/logout')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(200);
    expect(logoutRes.body.data.loggedOut).toBe(true);

    await agent.get('/api/auth/me').expect(401);

    const badLogin = await agent
      .post('/api/auth/login')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'bob@company.test', password: 'WrongPassword1' })
      .expect(401);
    expect(badLogin.body.error.code).toBe('INVALID_CREDENTIALS');

    await agent
      .post('/api/auth/login')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'bob@company.test', password: 'BobPassword123' })
      .expect(200);

    const meAfterLogin = await agent.get('/api/auth/me').expect(200);
    expect(meAfterLogin.body.data.user.email).toBe('bob@company.test');
  });

  it('rejects inactive users and disallowed CSRF origins', async () => {
    const { agent, userId } = await registerTestAccount({
      fullName: 'Charlie User',
      email: 'charlie@company.test',
      password: 'CharliePass123',
    });

    const csrfRes = await agent
      .post('/api/links')
      .set('Origin', 'https://attacker.example')
      .send({ originalUrl: 'https://example.com' })
      .expect(403);
    expect(csrfRes.body.error.code).toBe('CSRF_ORIGIN_DENIED');

    await pool.query('UPDATE users SET is_active = 0 WHERE id = ?', [userId]);

    const inactiveMe = await agent.get('/api/auth/me').expect(403);
    expect(inactiveMe.body.error.code).toBe('USER_INACTIVE');

    const inactiveLogin = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'charlie@company.test', password: 'CharliePass123' })
      .expect(403);
    expect(inactiveLogin.body.error.code).toBe('USER_INACTIVE');
  });

  it('rejects cookie-authenticated state-changing requests missing Origin, Referer, and Sec-Fetch-Site', async () => {
    const { agent } = await registerTestAccount({
      fullName: 'Csrf Tester',
      email: 'csrf-strict@company.test',
      password: 'CsrfPassword123',
    });

    const missingHeadersCreate = await agent
      .post('/api/links')
      .send({ originalUrl: 'https://example.com/no-origin' })
      .expect(403);
    expect(missingHeadersCreate.body.error.code).toBe('CSRF_ORIGIN_DENIED');

    const missingHeadersLogout = await agent
      .post('/api/auth/logout')
      .expect(403);
    expect(missingHeadersLogout.body.error.code).toBe('CSRF_ORIGIN_DENIED');

    const crossSiteRes = await agent
      .post('/api/links')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ originalUrl: 'https://example.com/cross-site' })
      .expect(403);
    expect(crossSiteRes.body.error.code).toBe('CSRF_ORIGIN_DENIED');

    // Referer from allowed frontend origin succeeds
    await agent
      .post('/api/links')
      .set('Referer', `${TEST_FRONTEND_ORIGIN}/`)
      .send({ originalUrl: 'https://example.com/allowed-referer' })
      .expect(201);
  });

  it('rate-limits excessive login and registration attempts with 429', async () => {
    let loginLimitHit = false;
    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ email: 'nonexistent@company.test', password: 'WrongPassword1' });

      if (res.status === 429) {
        expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
        expect(res.headers['ratelimit-limit']).toBeDefined();
        loginLimitHit = true;
        break;
      }
      expect(res.status).toBe(401);
    }
    expect(loginLimitHit).toBe(true);

    let registerLimitHit = false;
    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/api/auth/register')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({});

      if (res.status === 429) {
        expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
        expect(res.headers['ratelimit-limit']).toBeDefined();
        registerLimitHit = true;
        break;
      }
      expect(res.status).toBe(400);
    }
    expect(registerLimitHit).toBe(true);
  });
});
