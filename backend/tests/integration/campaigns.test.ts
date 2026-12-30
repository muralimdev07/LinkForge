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

describe('Campaigns, Multi-Tenant Isolation & RBAC Integration', () => {
  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('supports campaign CRUD, validation, link assignment/detachment, and metrics', async () => {
    const { agent, workspaceId } = await registerTestAccount({
      fullName: 'Campaign Owner',
      email: 'camp-owner@company.test',
      password: 'CampaignPass123',
      workspaceName: 'Marketing Corp',
    });

    const badDateRes = await agent
      .post('/api/campaigns')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        name: 'Invalid Window',
        startsAt: '2026-08-10T00:00:00.000Z',
        endsAt: '2026-08-01T00:00:00.000Z',
      })
      .expect(400);
    expect(badDateRes.body.error.code).toBe('VALIDATION_ERROR');

    const createRes = await agent
      .post('/api/campaigns')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        workspaceId: 999999,
        name: 'Q1 Launch',
        description: 'Launch links',
        utmSource: 'newsletter',
        utmMedium: 'email',
        utmCampaign: 'q1_launch',
        startsAt: '2026-01-01T00:00:00.000Z',
        endsAt: '2026-03-31T23:59:59.000Z',
      })
      .expect(201);

    const campaign = createRes.body.data;
    expect(campaign.workspaceId).toBe(workspaceId);
    expect(campaign.linkCount).toBe(0);
    expect(campaign.clickCount).toBe(0);

    const dupRes = await agent
      .post('/api/campaigns')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ name: 'Q1 Launch' })
      .expect(409);
    expect(dupRes.body.error.code).toBe('CAMPAIGN_NAME_EXISTS');

    const badPartialDate = await agent
      .put(`/api/campaigns/${campaign.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ endsAt: '2025-12-01T00:00:00.000Z' })
      .expect(400);
    expect(badPartialDate.body.error.code).toBe('INVALID_DATE_RANGE');

    const link1 = (
      await agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({
          originalUrl: 'https://example.com/one',
          campaignId: campaign.id,
        })
        .expect(201)
    ).body.data;

    const link2 = (
      await agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ originalUrl: 'https://example.com/two' })
        .expect(201)
    ).body.data;

    await agent
      .put(`/api/links/${link2.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ campaignId: campaign.id })
      .expect(200);

    await request(app).get(`/${link1.shortCode}`).expect(302);
    await request(app).get(`/${link1.shortCode}`).expect(302);
    await request(app).get(`/${link2.shortCode}`).expect(302);
    await request(app)
      .get(`/${link1.shortCode}`)
      .set('User-Agent', 'curl/8.5.0')
      .expect(302);

    const detail = await agent.get(`/api/campaigns/${campaign.id}`).expect(200);
    expect(detail.body.data.linkCount).toBe(2);
    expect(detail.body.data.clickCount).toBe(3);
    expect(detail.body.data.botClickCount).toBe(1);

    const filtered = await agent
      .get(`/api/links?campaignId=${campaign.id}`)
      .expect(200);
    expect(filtered.body.data.items).toHaveLength(2);

    await agent
      .put(`/api/links/${link2.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ campaignId: null })
      .expect(200);

    const afterDetach = await agent
      .get(`/api/campaigns/${campaign.id}`)
      .expect(200);
    expect(afterDetach.body.data.linkCount).toBe(1);
    expect(afterDetach.body.data.clickCount).toBe(2);

    await agent
      .delete(`/api/campaigns/${campaign.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(200);

    await agent.get(`/api/campaigns/${campaign.id}`).expect(404);

    const preservedLink = await agent.get(`/api/links/${link1.id}`).expect(200);
    expect(preservedLink.body.data.campaignId).toBeNull();
    expect(preservedLink.body.data.clickCount).toBe(2);
  });

  it('enforces multi-tenant isolation and viewer read-only permissions', async () => {
    const alice = await registerTestAccount({
      fullName: 'Alice Owner',
      email: 'alice-iso@company.test',
      password: 'IsoPassword123',
      workspaceName: 'Alpha Workspace',
    });

    const bob = await registerTestAccount({
      fullName: 'Bob Other',
      email: 'bob-iso@company.test',
      password: 'IsoPassword456',
      workspaceName: 'Beta Workspace',
    });

    const aliceCampaign = (
      await alice.agent
        .post('/api/campaigns')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ name: 'Shared Name' })
        .expect(201)
    ).body.data;

    // Same name is allowed in separate workspace
    await bob.agent
      .post('/api/campaigns')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ name: 'Shared Name' })
      .expect(201);

    // Cross-workspace header rejected
    const foreignHeaderRes = await bob.agent
      .get('/api/campaigns')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(403);
    expect(foreignHeaderRes.body.error.code).toBe('WORKSPACE_ACCESS_DENIED');

    // Cross-workspace campaign read & link assignment rejected
    await bob.agent.get(`/api/campaigns/${aliceCampaign.id}`).expect(404);

    const crossPost = await bob.agent
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({
        originalUrl: 'https://example.com/cross',
        campaignId: aliceCampaign.id,
      })
      .expect(404);
    expect(crossPost.body.error.code).toBe('CAMPAIGN_NOT_FOUND');

    const bobLink = (
      await bob.agent
        .post('/api/links')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ originalUrl: 'https://example.com/bob' })
        .expect(201)
    ).body.data;

    await bob.agent
      .put(`/api/links/${bobLink.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ campaignId: aliceCampaign.id })
      .expect(404);

    // Grant Bob viewer access to Alice's workspace
    await pool.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'viewer')`,
      [alice.workspaceId, bob.userId]
    );

    const missingSelection = await bob.agent.get('/api/campaigns').expect(400);
    expect(missingSelection.body.error.code).toBe('WORKSPACE_SELECTION_REQUIRED');

    await bob.agent
      .get('/api/campaigns')
      .set('X-Workspace-Id', String(alice.workspaceId))
      .expect(200);

    const viewerCreateCamp = await bob.agent
      .post('/api/campaigns')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(alice.workspaceId))
      .send({ name: 'Viewer Blocked' })
      .expect(403);
    expect(viewerCreateCamp.body.error.code).toBe('INSUFFICIENT_ROLE');

    const viewerCreateLink = await bob.agent
      .post('/api/links')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(alice.workspaceId))
      .send({ originalUrl: 'https://example.com/viewer-blocked' })
      .expect(403);
    expect(viewerCreateLink.body.error.code).toBe('INSUFFICIENT_ROLE');
  });
});
