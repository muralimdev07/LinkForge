import crypto from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { pool } from '../../src/config/database.js';
import { hashClientIp } from '../../src/utils/shortCode.js';
import {
  registerTestAccount,
  TEST_FRONTEND_ORIGIN,
} from '../helpers/testApp.js';
import {
  closeTestDatabase,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from '../helpers/testDb.js';

interface CountRow extends RowDataPacket {
  cnt: number;
}

interface ColumnInfoRow extends RowDataPacket {
  Field: string;
  Collation: string;
}

interface ClickAuditRow extends RowDataPacket {
  ip_hash: string | null;
  device_type: string | null;
}

describe('Links CRUD, Redirect & Click Tracking Integration', () => {
  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('requires authentication on /api/links', async () => {
    await request(app).get('/api/links').expect(401);
    await request(app)
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ originalUrl: 'https://example.com' })
      .expect(401);
  });

  it('validates URLs and performs full CRUD with pagination', async () => {
    const { agent } = await registerTestAccount({
      fullName: 'Links Tester',
      email: 'links@company.test',
      password: 'LinksPass123',
    });

    for (const badUrl of [
      'not-a-url',
      'javascript:alert(1)',
      '',
      'http://localhost:5000/abc1234',
      'http://127.0.0.1:8080/internal',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.5/admin',
      'http://192.168.1.10/router',
      'http://[::1]/local',
      'https://user:secret@example.com/phish',
    ]) {
      const badRes = await agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ originalUrl: badUrl })
        .expect(400);
      expect(badRes.body.error.code).toBe('VALIDATION_ERROR');
    }

    // Legitimate public URLs with ports, subdomains, paths, queries, and fragments remain allowed
    const complexPublicRes = await agent
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        originalUrl: 'https://docs.example.com:8443/v2/guide?ref=launch#getting-started',
        title: 'Complex Public URL',
      })
      .expect(201);
    expect(complexPublicRes.body.data.originalUrl).toBe(
      'https://docs.example.com:8443/v2/guide?ref=launch#getting-started'
    );
    await agent
      .delete(`/api/links/${complexPublicRes.body.data.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(200);

    const createdIds: number[] = [];
    const shortCodes = new Set<string>();

    for (let i = 1; i <= 3; i += 1) {
      const createRes = await agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({
          originalUrl: `https://example.com/path-${i}`,
          title: `Link ${i}`,
        })
        .expect(201);

      const link = createRes.body.data;
      createdIds.push(link.id);
      shortCodes.add(link.shortCode);
      expect(link.clickCount).toBe(0);
    }

    expect(shortCodes.size).toBe(3);

    const page1 = await agent.get('/api/links?page=1&limit=2').expect(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.pagination.totalItems).toBe(3);
    expect(page1.body.data.pagination.totalPages).toBe(2);

    const targetId = createdIds[0]!;
    const single = await agent.get(`/api/links/${targetId}`).expect(200);
    expect(single.body.data.id).toBe(targetId);

    const updated = await agent
      .put(`/api/links/${targetId}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        originalUrl: 'https://example.com/updated-destination',
        title: 'Updated Link',
      })
      .expect(200);
    expect(updated.body.data.originalUrl).toBe(
      'https://example.com/updated-destination'
    );
    expect(updated.body.data.title).toBe('Updated Link');

    await agent
      .delete(`/api/links/${targetId}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(200);

    await agent.get(`/api/links/${targetId}`).expect(404);
  });

  it('redirects public /:shortCode, records exact click counts, and handles 404/410', async () => {
    const { agent } = await registerTestAccount({
      fullName: 'Redirect Tester',
      email: 'redirect@company.test',
      password: 'RedirectPass123',
    });

    const activeRes = await agent
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        originalUrl: 'https://example.com/target-page',
        title: 'Active Redirect',
      })
      .expect(201);
    const activeLink = activeRes.body.data;

    for (let i = 0; i < 3; i += 1) {
      const redir = await request(app)
        .get(`/${activeLink.shortCode}`)
        .set('User-Agent', 'Mozilla/5.0 TestBrowser')
        .expect(302);
      expect(redir.headers.location).toBe('https://example.com/target-page');
    }

    const [clickRows] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS cnt FROM clicks WHERE link_id = ?',
      [activeLink.id]
    );
    expect(Number(clickRows[0]?.cnt)).toBe(3);

    const linkAfter = await agent.get(`/api/links/${activeLink.id}`).expect(200);
    expect(linkAfter.body.data.clickCount).toBe(3);

    const expiredRes = await agent
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        originalUrl: 'https://example.com/expired',
        expiresAt: '2020-01-01T00:00:00.000Z',
      })
      .expect(201);

    const expiredHit = await request(app)
      .get(`/${expiredRes.body.data.shortCode}`)
      .expect(410);
    expect(expiredHit.body.error.code).toBe('LINK_EXPIRED');

    const missingHit = await request(app).get('/unknownCode999').expect(404);
    expect(missingHit.body.error.code).toBe('LINK_NOT_FOUND');
  });

  it('enforces case-sensitive Base62 short codes for uniqueness, lookup, and redirect', async () => {
    const [colRows] = await pool.query<ColumnInfoRow[]>(
      'SHOW FULL COLUMNS FROM links WHERE Field = ?',
      ['short_code']
    );
    expect(colRows[0]?.Collation).toBe('utf8mb4_bin');

    const { agent, workspaceId, userId } = await registerTestAccount({
      fullName: 'Case Tester',
      email: 'case@company.test',
      password: 'CasePass123',
    });

    await pool.query(
      `INSERT INTO links (workspace_id, created_by, short_code, original_url, title, is_active)
       VALUES (?, ?, ?, ?, ?, 1), (?, ?, ?, ?, ?, 1)`,
      [
        workspaceId,
        userId,
        'CaseAa1',
        'https://example.com/upper-target',
        'Mixed Case Link',
        workspaceId,
        userId,
        'caseaa1',
        'https://example.com/lower-target',
        'Lower Case Link',
      ]
    );

    const upperRedirect = await request(app).get('/CaseAa1').expect(302);
    expect(upperRedirect.headers.location).toBe('https://example.com/upper-target');

    const lowerRedirect = await request(app).get('/caseaa1').expect(302);
    expect(lowerRedirect.headers.location).toBe('https://example.com/lower-target');

    const wrongCase = await request(app).get('/CASEAA1').expect(404);
    expect(wrongCase.body.error.code).toBe('LINK_NOT_FOUND');

    const listRes = await agent.get('/api/links').expect(200);
    expect(listRes.body.data.items).toHaveLength(2);
    for (const item of listRes.body.data.items as Array<{
      shortCode: string;
      clickCount: number;
    }>) {
      expect(['CaseAa1', 'caseaa1']).toContain(item.shortCode);
      expect(item.clickCount).toBe(1);
    }
  });

  it('ignores spoofed Host headers when generating shortUrl', async () => {
    const { agent } = await registerTestAccount({
      fullName: 'Host Tester',
      email: 'host@company.test',
      password: 'HostPass123',
    });

    const createRes = await agent
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('Host', 'attacker.evil')
      .send({ originalUrl: 'https://example.com/safe-target' })
      .expect(201);

    expect(createRes.body.data.shortUrl).toMatch(/^http:\/\/localhost:5000\/[A-Za-z0-9]+$/);
    expect(createRes.body.data.shortUrl).not.toContain('attacker.evil');

    const listRes = await agent
      .get('/api/links')
      .set('Host', 'attacker.evil')
      .expect(200);

    expect(listRes.body.data.items[0].shortUrl).toMatch(
      /^http:\/\/localhost:5000\/[A-Za-z0-9]+$/
    );
    expect(listRes.body.data.items[0].shortUrl).not.toContain('attacker.evil');
  });

  it('uses salted HMAC for IP hashing, skips clicks on HEAD, and separates bot clicks from analytics counts', async () => {
    const rawIp = '203.0.113.42';
    const unsalted = crypto.createHash('sha256').update(rawIp).digest('hex');
    const saltedA = hashClientIp(rawIp, 'salt-alpha-minimum-32-characters-0001');
    const saltedB = hashClientIp(rawIp, 'salt-beta-minimum-32-characters-00002');
    const mappedV6 = hashClientIp(
      `::ffff:${rawIp}`,
      'salt-alpha-minimum-32-characters-0001'
    );

    expect(saltedA).toHaveLength(64);
    expect(saltedA).not.toBe(unsalted);
    expect(saltedA).not.toBe(saltedB);
    expect(mappedV6).toBe(saltedA);

    const { agent } = await registerTestAccount({
      fullName: 'Analytics Accuracy Tester',
      email: 'analytics@company.test',
      password: 'AnalyticsPass123',
    });

    const link = (
      await agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ originalUrl: 'https://example.com/analytics-target' })
        .expect(201)
    ).body.data;

    // HEAD request redirects cleanly without recording a click
    const headRes = await request(app).head(`/${link.shortCode}`).expect(302);
    expect(headRes.headers.location).toBe('https://example.com/analytics-target');
    expect(headRes.headers['cache-control']).toBe('no-store');

    const [clicksAfterHead] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS cnt FROM clicks WHERE link_id = ?',
      [link.id]
    );
    expect(Number(clicksAfterHead[0]?.cnt)).toBe(0);

    // Human GET click
    await request(app)
      .get(`/${link.shortCode}`)
      .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
      .expect(302);

    // Bot GET clicks (recorded as bot in DB, excluded from human clickCount)
    await request(app)
      .get(`/${link.shortCode}`)
      .set('User-Agent', 'Googlebot/2.1 (+http://www.google.com/bot.html)')
      .expect(302);

    await request(app)
      .get(`/${link.shortCode}`)
      .set('User-Agent', 'Slackbot-LinkExpanding 1.0')
      .expect(302);

    const [clickRows] = await pool.query<ClickAuditRow[]>(
      'SELECT ip_hash, device_type FROM clicks WHERE link_id = ? ORDER BY id ASC',
      [link.id]
    );
    expect(clickRows).toHaveLength(3);
    expect(clickRows[0]?.device_type).toBe('desktop');
    expect(clickRows[1]?.device_type).toBe('bot');
    expect(clickRows[2]?.device_type).toBe('bot');

    // Stored ip_hash is salted HMAC (never unsalted SHA-256 of loopback IP)
    const unsaltedLocal = crypto.createHash('sha256').update('127.0.0.1').digest('hex');
    expect(clickRows[0]?.ip_hash).toHaveLength(64);
    expect(clickRows[0]?.ip_hash).not.toBe(unsaltedLocal);

    const linkAfter = await agent.get(`/api/links/${link.id}`).expect(200);
    expect(linkAfter.body.data.clickCount).toBe(1);
    expect(linkAfter.body.data.botClickCount).toBe(2);
  });
});
