import type { RowDataPacket } from 'mysql2/promise';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pool } from '../../src/config/database.js';
import { logger } from '../../src/config/logger.js';
import { resetInviteResendRateLimiterForTesting } from '../../src/middleware/rateLimit.js';
import {
  registerTestAccount,
  TEST_FRONTEND_ORIGIN,
} from '../helpers/testApp.js';
import {
  closeTestDatabase,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from '../helpers/testDb.js';

const { mockSendEmail } = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
}));

vi.mock('resend', () => ({
  Resend: class MockResend {
    emails = {
      send: mockSendEmail,
    };
  },
}));

interface CountRow extends RowDataPacket {
  cnt: number;
}

interface InvitationEmailRow extends RowDataPacket {
  id: number;
  email_status: string;
  email_provider_id: string | null;
  email_error: string | null;
  token_hash: string;
}

function extractUrlFromText(text: string): string {
  const match = /https?:\/\/[^\s"'<>]+/.exec(text);
  if (!match) {
    throw new Error('Could not extract invitation URL from email text');
  }
  return match[0];
}

function extractToken(urlString: string): string {
  const parsed = new URL(urlString);
  const token = parsed.searchParams.get('token');
  if (!token) {
    throw new Error(`Missing token in URL: ${urlString}`);
  }
  return token;
}

describe('Workspace Invitation Transactional Email Integration (Resend)', () => {
  const originalResendApiKey = process.env.RESEND_API_KEY;
  const originalEmailFrom = process.env.EMAIL_FROM;
  const originalEmailFromName = process.env.EMAIL_FROM_NAME;

  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    await resetInviteResendRateLimiterForTesting();
    mockSendEmail.mockReset();
    process.env.RESEND_API_KEY = 're_test_mock_api_key';
    process.env.EMAIL_FROM = 'invites@linkforge.test';
    process.env.EMAIL_FROM_NAME = 'LinkForge';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalResendApiKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = originalResendApiKey;
    }
    if (originalEmailFrom === undefined) {
      delete process.env.EMAIL_FROM;
    } else {
      process.env.EMAIL_FROM = originalEmailFrom;
    }
    if (originalEmailFromName === undefined) {
      delete process.env.EMAIL_FROM_NAME;
    } else {
      process.env.EMAIL_FROM_NAME = originalEmailFromName;
    }
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('delivers invitation email via mocked Resend without logging secrets and preserves acceptance', async () => {
    mockSendEmail.mockResolvedValue({
      data: { id: 're_msg_001' },
      error: null,
    });

    const infoSpy = vi.spyOn(logger, 'info');
    const warnSpy = vi.spyOn(logger, 'warn');
    const errorSpy = vi.spyOn(logger, 'error');

    const owner = await registerTestAccount({
      fullName: 'Alice Owner',
      email: 'alice-email@company.test',
      password: 'OwnerPass123',
      workspaceName: 'Acme Analytics',
    });

    const bob = await registerTestAccount({
      fullName: 'Bob Teammate',
      email: 'bob-email@company.test',
      password: 'BobPass123',
      workspaceName: 'Bob Solo',
    });

    const inviteRes = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'bob-email@company.test', role: 'admin' })
      .expect(201);

    const { invitation, inviteUrl, emailDelivery } = inviteRes.body.data;
    expect(emailDelivery).toMatchObject({
      status: 'sent',
      configured: true,
      sent: true,
      provider: 'resend',
      providerMessageId: 're_msg_001',
      errorMessage: null,
    });
    expect(invitation.emailStatus).toBe('sent');
    expect(invitation.emailSentAt).toBeTruthy();

    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    const emailPayload = mockSendEmail.mock.calls[0]?.[0] as {
      from: string;
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(emailPayload.from).toBe('LinkForge <invites@linkforge.test>');
    expect(emailPayload.to).toBe('bob-email@company.test');
    expect(emailPayload.subject).toContain('Acme Analytics');
    expect(emailPayload.html).toContain('Accept Invitation');
    expect(emailPayload.html).toContain('Acme Analytics');
    expect(emailPayload.html).toContain('Admin');
    expect(emailPayload.html).toContain(inviteUrl);
    expect(emailPayload.text).toContain(inviteUrl);
    expect(emailPayload.text).toContain('Acme Analytics');

    // Never expose raw invitation tokens, invite URLs, or Resend API keys in logs
    const rawToken = extractToken(inviteUrl);
    const allLoggedText = JSON.stringify([
      ...infoSpy.mock.calls,
      ...warnSpy.mock.calls,
      ...errorSpy.mock.calls,
    ]);
    expect(allLoggedText).not.toContain(rawToken);
    expect(allLoggedText).not.toContain(inviteUrl);
    expect(allLoggedText).not.toContain('re_test_mock_api_key');

    // Existing acceptance workflow continues working using the emailed link
    const emailedUrl = extractUrlFromText(emailPayload.text);
    const acceptRes = await bob.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: extractToken(emailedUrl) })
      .expect(200);

    expect(acceptRes.body.data.membershipCreated).toBe(true);
    expect(acceptRes.body.data.workspace.id).toBe(owner.workspaceId);
    expect(acceptRes.body.data.workspace.role).toBe('admin');
  });

  it('keeps single invitation record when Resend fails on creation and supports retry without duplicates', async () => {
    const owner = await registerTestAccount({
      fullName: 'Alice Owner',
      email: 'alice-retry@company.test',
      password: 'OwnerPass123',
      workspaceName: 'Retry Labs',
    });

    const teammate = await registerTestAccount({
      fullName: 'Clara Member',
      email: 'clara-retry@company.test',
      password: 'ClaraPass123',
    });

    mockSendEmail.mockResolvedValueOnce({
      data: null,
      error: { message: 'Sender domain verification pending' },
    });

    const createRes = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'clara-retry@company.test', role: 'member' })
      .expect(201);

    const { invitation, inviteUrl, emailDelivery } = createRes.body.data;
    expect(emailDelivery.status).toBe('failed');
    expect(emailDelivery.sent).toBe(false);
    expect(emailDelivery.configured).toBe(true);
    expect(emailDelivery.errorMessage).toContain('Sender domain verification pending');
    expect(invitation.emailStatus).toBe('failed');
    expect(inviteUrl).toContain('/invitations/accept?token=');

    // Duplicate invitation creation is still rejected
    await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'clara-retry@company.test', role: 'member' })
      .expect(409);

    // Retry fails -> returns 502 and leaves the original fallback link functional
    mockSendEmail.mockRejectedValueOnce(new Error('Upstream timeout'));
    const failedRetryRes = await owner.agent
      .post(`/api/team/invitations/${invitation.id}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({})
      .expect(502);
    expect(failedRetryRes.body.error.code).toBe('EMAIL_DELIVERY_FAILED');

    // Retry succeeds -> updates same record without creating a duplicate row or exposing token
    mockSendEmail.mockResolvedValueOnce({
      data: { id: 're_msg_retry_ok' },
      error: null,
    });

    const retryRes = await owner.agent
      .post(`/api/team/invitations/${invitation.id}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({})
      .expect(200);

    expect(retryRes.body.data.emailDelivery).toMatchObject({
      status: 'sent',
      sent: true,
      provider: 'resend',
      providerMessageId: 're_msg_retry_ok',
    });
    expect(retryRes.body.data.invitation.id).toBe(invitation.id);
    expect(retryRes.body.data.invitation.emailStatus).toBe('sent');
    expect(retryRes.body.data.inviteUrl).toBeUndefined();
    expect(retryRes.body.data.invitePath).toBeUndefined();
    expect(retryRes.body.data.invitation.token_hash).toBeUndefined();

    // Still only a single invitation row in MySQL
    const [countRows] = await pool.query<CountRow[]>(
      'SELECT COUNT(*) AS cnt FROM workspace_invitations WHERE workspace_id = ? AND email = ?',
      [owner.workspaceId, 'clara-retry@company.test']
    );
    expect(Number(countRows[0]?.cnt)).toBe(1);

    const [dbRows] = await pool.query<InvitationEmailRow[]>(
      'SELECT id, email_status, email_provider_id, email_error, token_hash FROM workspace_invitations WHERE id = ?',
      [invitation.id]
    );
    expect(dbRows[0]?.email_status).toBe('sent');
    expect(dbRows[0]?.email_provider_id).toBe('re_msg_retry_ok');
    expect(dbRows[0]?.email_error).toBeNull();

    // Retried email contains a working acceptance link
    const retriedEmailPayload = mockSendEmail.mock.calls[2]?.[0] as { text: string };
    const retriedToken = extractToken(extractUrlFromText(retriedEmailPayload.text));
    expect(JSON.stringify(retryRes.body)).not.toContain(retriedToken);

    const acceptRes = await teammate.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: retriedToken })
      .expect(200);
    expect(acceptRes.body.data.workspace.id).toBe(owner.workspaceId);
  });

  it('rejects resending revoked, expired, accepted invitations and unconfigured server state', async () => {
    const owner = await registerTestAccount({
      fullName: 'Alice Owner',
      email: 'alice-state@company.test',
      password: 'OwnerPass123',
      workspaceName: 'State Checks',
    });

    mockSendEmail.mockResolvedValue({
      data: { id: 're_msg_state' },
      error: null,
    });

    // 1. Revoked invitation
    const revokedCreated = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'revoked@company.test', role: 'viewer' })
      .expect(201);
    const revokedId = revokedCreated.body.data.invitation.id as number;

    await owner.agent
      .delete(`/api/team/invitations/${revokedId}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(200);

    const resendRevoked = await owner.agent
      .post(`/api/team/invitations/${revokedId}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({})
      .expect(410);
    expect(resendRevoked.body.error.code).toBe('INVITATION_REVOKED');

    // 2. Expired invitation
    const expiredCreated = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'expired@company.test', role: 'member' })
      .expect(201);
    const expiredId = expiredCreated.body.data.invitation.id as number;

    await pool.query(
      'UPDATE workspace_invitations SET expires_at = DATE_SUB(NOW(), INTERVAL 2 HOUR) WHERE id = ?',
      [expiredId]
    );

    const resendExpired = await owner.agent
      .post(`/api/team/invitations/${expiredId}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({})
      .expect(410);
    expect(resendExpired.body.error.code).toBe('INVITATION_EXPIRED');

    // 3. Accepted invitation
    const invitee = await registerTestAccount({
      fullName: 'Accepted User',
      email: 'accepted@company.test',
      password: 'AcceptedPass123',
    });
    const acceptedCreated = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'accepted@company.test', role: 'member' })
      .expect(201);
    const acceptedId = acceptedCreated.body.data.invitation.id as number;

    await invitee.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: extractToken(acceptedCreated.body.data.inviteUrl) })
      .expect(200);

    const resendAccepted = await owner.agent
      .post(`/api/team/invitations/${acceptedId}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({})
      .expect(410);
    expect(resendAccepted.body.error.code).toBe('INVITATION_ALREADY_USED');

    // 4. Unconfigured Resend during creation & explicit resend
    process.env.RESEND_API_KEY = '';
    const unconfiguredCreate = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'manual@company.test', role: 'member' })
      .expect(201);
    expect(unconfiguredCreate.body.data.emailDelivery).toMatchObject({
      status: 'not_sent',
      configured: false,
      sent: false,
    });
    expect(unconfiguredCreate.body.data.invitation.emailStatus).toBe('not_sent');

    const manualId = unconfiguredCreate.body.data.invitation.id as number;
    const resendUnavailable = await owner.agent
      .post(`/api/team/invitations/${manualId}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({})
      .expect(503);
    expect(resendUnavailable.body.error.code).toBe('EMAIL_SERVICE_UNAVAILABLE');
  });

  it('enforces authorization, cross-workspace isolation, and resend rate limiting', async () => {
    mockSendEmail.mockResolvedValue({
      data: { id: 're_msg_auth' },
      error: null,
    });

    const ownerB = await registerTestAccount({
      fullName: 'Owner B',
      email: 'owner-b-email@company.test',
      password: 'OwnerPass123',
      workspaceName: 'Workspace B',
    });

    const ownerA = await registerTestAccount({
      fullName: 'Owner A',
      email: 'owner-a-email@company.test',
      password: 'OwnerPass123',
      workspaceName: 'Workspace A',
    });

    const memberA = await registerTestAccount({
      fullName: 'Member A',
      email: 'member-a-email@company.test',
      password: 'MemberPass123',
    });

    const inviteForMember = await ownerA.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'member-a-email@company.test', role: 'member' })
      .expect(201);

    await memberA.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: extractToken(inviteForMember.body.data.inviteUrl) })
      .expect(200);

    // Pending invitation in Workspace A
    const pendingInviteRes = await ownerA.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'pending-target@company.test', role: 'viewer' })
      .expect(201);
    const pendingInviteId = pendingInviteRes.body.data.invitation.id as number;

    // Member in Workspace A cannot resend (403)
    await memberA.agent
      .post(`/api/team/invitations/${pendingInviteId}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(ownerA.workspaceId))
      .send({})
      .expect(403);

    // Owner of Workspace B cannot resend Workspace A invitation (404 under Workspace B)
    await ownerB.agent
      .post(`/api/team/invitations/${pendingInviteId}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({})
      .expect(404);

    // Owner of Workspace B spoofing X-Workspace-Id for Workspace A gets 403
    await ownerB.agent
      .post(`/api/team/invitations/${pendingInviteId}/resend`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(ownerA.workspaceId))
      .send({})
      .expect(403);

    // Rate limiting kicks in after configured limit (default 5 per 15 min)
    let rateLimited = false;
    for (let i = 0; i < 8; i += 1) {
      const res = await ownerA.agent
        .post(`/api/team/invitations/${pendingInviteId}/resend`)
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({});

      if (res.status === 429) {
        expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
        expect(res.headers['ratelimit-limit']).toBeDefined();
        rateLimited = true;
        break;
      }

      expect(res.status).toBe(200);
    }
    expect(rateLimited).toBe(true);
  });
});
