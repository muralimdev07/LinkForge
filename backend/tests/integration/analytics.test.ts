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

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

describe('Analytics Dashboard & Insights Integration', () => {
  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('requires authentication and rejects invalid query parameters', async () => {
    for (const path of [
      '/api/analytics/overview',
      '/api/analytics/trends',
      '/api/analytics/top-links',
      '/api/analytics/campaigns',
    ]) {
      await request(app).get(path).expect(401);
    }

    const { agent } = await registerTestAccount({
      fullName: 'Query Validator',
      email: 'analytics-val@company.test',
      password: 'AnalyticsPass123',
    });

    await agent
      .get('/api/analytics/overview?from=not-a-date')
      .expect(400);

    await agent
      .get('/api/analytics/overview?from=2026-06-10&to=2026-06-01')
      .expect(400);

    await agent
      .get('/api/analytics/overview?from=2024-01-01&to=2026-01-01')
      .expect(400);

    await agent
      .get('/api/analytics/overview?preset=invalid')
      .expect(400);

    await agent
      .get('/api/analytics/trends?granularity=hourly')
      .expect(400);

    await agent
      .get('/api/analytics/top-links?limit=999')
      .expect(400);
  });

  it('handles empty workspace datasets cleanly', async () => {
    const { agent } = await registerTestAccount({
      fullName: 'Empty Workspace Owner',
      email: 'empty-analytics@company.test',
      password: 'AnalyticsPass123',
    });

    const overview = await agent
      .get('/api/analytics/overview?preset=7d')
      .expect(200);
    expect(overview.body.data).toMatchObject({
      totalLinks: 0,
      activeLinks: 0,
      totalClicks: 0,
      clicksInRange: 0,
      botClicksInRange: 0,
      totalCampaigns: 0,
    });

    const trends = await agent
      .get('/api/analytics/trends?preset=7d&granularity=daily')
      .expect(200);
    expect(trends.body.data.series).toHaveLength(7);
    expect(
      trends.body.data.series.every((p: { clicks: number }) => p.clicks === 0)
    ).toBe(true);
    expect(trends.body.data.weeklySummary).toEqual([]);
    expect(trends.body.data.monthlySummary).toEqual([]);

    const topLinks = await agent.get('/api/analytics/top-links').expect(200);
    expect(topLinks.body.data.items).toEqual([]);

    const campaigns = await agent.get('/api/analytics/campaigns').expect(200);
    expect(campaigns.body.data.items).toEqual([]);
  });

  it('computes overview, daily/weekly/monthly trends, date filters, top links, and campaign performance', async () => {
    const owner = await registerTestAccount({
      fullName: 'Analytics Owner',
      email: 'owner-analytics@company.test',
      password: 'AnalyticsPass123',
      workspaceName: 'Growth Team',
    });

    // Create 2 campaigns
    const camp1 = (
      await owner.agent
        .post('/api/campaigns')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ name: 'Spring Launch', utmSource: 'email' })
        .expect(201)
    ).body.data;

    const camp2 = (
      await owner.agent
        .post('/api/campaigns')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ name: 'Empty Campaign' })
        .expect(201)
    ).body.data;

    // Create 3 links: 2 active (in camp1) and 1 expired (unassigned)
    const link1 = (
      await owner.agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({
          originalUrl: 'https://example.com/product-a',
          title: 'Product A',
          campaignId: camp1.id,
        })
        .expect(201)
    ).body.data;

    const link2 = (
      await owner.agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({
          originalUrl: 'https://example.com/product-b',
          title: 'Product B',
          campaignId: camp1.id,
        })
        .expect(201)
    ).body.data;

    await owner.agent
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        originalUrl: 'https://example.com/expired-promo',
        title: 'Expired Promo',
        expiresAt: '2020-01-01T00:00:00.000Z',
      })
      .expect(201);

    // Trigger real redirects today (2 human clicks on link1, 1 human click on link2, 1 bot click on link1)
    await request(app)
      .get(`/${link1.shortCode}`)
      .set('User-Agent', 'Mozilla/5.0')
      .expect(302);
    await request(app)
      .get(`/${link1.shortCode}`)
      .set('User-Agent', 'Mozilla/5.0')
      .expect(302);
    await request(app)
      .get(`/${link2.shortCode}`)
      .set('User-Agent', 'Mozilla/5.0')
      .expect(302);
    await request(app)
      .get(`/${link1.shortCode}`)
      .set('User-Agent', 'Googlebot/2.1')
      .expect(302);

    // Insert an older historical click 20 days ago on link2
    const twentyDaysAgo = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    await pool.query(
      `INSERT INTO clicks (workspace_id, link_id, clicked_at, device_type)
       VALUES (?, ?, ?, 'desktop')`,
      [owner.workspaceId, link2.id, twentyDaysAgo]
    );

    const todayStr = formatUtcDate(new Date());
    const threeDaysAgoStr = formatUtcDate(
      new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
    );

    // 30d overview sees all 4 human clicks (3 today + 1 twenty days ago)
    const overview30 = await owner.agent
      .get('/api/analytics/overview?preset=30d')
      .expect(200);
    expect(overview30.body.data).toMatchObject({
      totalLinks: 3,
      activeLinks: 2,
      totalClicks: 4,
      clicksInRange: 4,
      botClicksInRange: 1,
      totalCampaigns: 2,
    });

    // 7d overview excludes the 20-day-old click from clicksInRange while totalClicks stays 4
    const overview7 = await owner.agent
      .get('/api/analytics/overview?preset=7d')
      .expect(200);
    expect(overview7.body.data.clicksInRange).toBe(3);
    expect(overview7.body.data.totalClicks).toBe(4);
    expect(overview7.body.data.botClicksInRange).toBe(1);

    // Custom date range (last 3 days to today)
    const customTrends = await owner.agent
      .get(
        `/api/analytics/trends?from=${threeDaysAgoStr}&to=${todayStr}&granularity=daily`
      )
      .expect(200);
    const todayPoint = customTrends.body.data.series.find(
      (p: { period: string }) => p.period === todayStr
    );
    expect(todayPoint).toMatchObject({ period: todayStr, clicks: 3, botClicks: 1 });
    expect(customTrends.body.data.weeklySummary.length).toBeGreaterThanOrEqual(1);
    expect(customTrends.body.data.monthlySummary.length).toBeGreaterThanOrEqual(1);

    // Weekly and monthly trend granularities
    const weeklyTrends = await owner.agent
      .get('/api/analytics/trends?preset=30d&granularity=weekly')
      .expect(200);
    expect(weeklyTrends.body.data.granularity).toBe('weekly');
    expect(weeklyTrends.body.data.series.length).toBeGreaterThanOrEqual(1);

    const monthlyTrends = await owner.agent
      .get('/api/analytics/trends?preset=90d&granularity=monthly')
      .expect(200);
    expect(monthlyTrends.body.data.granularity).toBe('monthly');
    expect(monthlyTrends.body.data.series.length).toBeGreaterThanOrEqual(1);

    // Top links ranked within 7d (link1 has 2 today, link2 has 1 today)
    const top7d = await owner.agent
      .get('/api/analytics/top-links?preset=7d&limit=5')
      .expect(200);
    expect(top7d.body.data.items).toHaveLength(3);
    expect(top7d.body.data.items[0]).toMatchObject({
      id: link1.id,
      shortCode: link1.shortCode,
      originalUrl: 'https://example.com/product-a',
      totalClicks: 2,
      botClicks: 1,
    });
    expect(top7d.body.data.items[1]).toMatchObject({
      id: link2.id,
      totalClicks: 1,
    });

    // Campaign performance (camp1 has 2 links, 3 human clicks in 7d / 4 in 30d; camp2 has 0 links, 0 clicks)
    const campPerf30 = await owner.agent
      .get('/api/analytics/campaigns?preset=30d')
      .expect(200);
    expect(campPerf30.body.data.items).toHaveLength(2);
    expect(campPerf30.body.data.items[0]).toMatchObject({
      id: camp1.id,
      name: 'Spring Launch',
      linkCount: 2,
      totalClicks: 4,
      botClicks: 1,
    });
    expect(campPerf30.body.data.items[1]).toMatchObject({
      id: camp2.id,
      name: 'Empty Campaign',
      linkCount: 0,
      totalClicks: 0,
    });
  });

  it('enforces cross-workspace isolation while allowing member/viewer read-only analytics', async () => {
    const alice = await registerTestAccount({
      fullName: 'Alice Owner',
      email: 'alice-an@company.test',
      password: 'AnalyticsPass123',
      workspaceName: 'Alice Workspace',
    });

    const bob = await registerTestAccount({
      fullName: 'Bob Other',
      email: 'bob-an@company.test',
      password: 'AnalyticsPass456',
      workspaceName: 'Bob Workspace',
    });

    const aliceLink = (
      await alice.agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ originalUrl: 'https://example.com/alice-only' })
        .expect(201)
    ).body.data;

    await request(app)
      .get(`/${aliceLink.shortCode}`)
      .set('User-Agent', 'Mozilla/5.0')
      .expect(302);

    // Bob's own workspace remains isolated (0 links, 0 clicks)
    const bobOwnOverview = await bob.agent
      .get('/api/analytics/overview')
      .expect(200);
    expect(bobOwnOverview.body.data.totalLinks).toBe(0);
    expect(bobOwnOverview.body.data.totalClicks).toBe(0);

    // Bob cannot read Alice's workspace analytics without membership
    await bob.agent
      .get('/api/analytics/overview')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(403);

    await bob.agent
      .get('/api/analytics/top-links')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(403);

    // Grant Bob viewer access to Alice's workspace; all 4 analytics endpoints succeed
    await pool.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'viewer')`,
      [alice.workspaceId, bob.userId]
    );

    const viewerOverview = await bob.agent
      .get('/api/analytics/overview')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(200);
    expect(viewerOverview.body.data.totalLinks).toBe(1);
    expect(viewerOverview.body.data.totalClicks).toBe(1);

    await bob.agent
      .get('/api/analytics/trends')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(200);

    await bob.agent
      .get('/api/analytics/top-links')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(200);

    await bob.agent
      .get('/api/analytics/campaigns')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(200);
  });
});
