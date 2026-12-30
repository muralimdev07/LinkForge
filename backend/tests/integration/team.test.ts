import crypto from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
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

interface InvitationTokenRow extends RowDataPacket {
  id: number;
  token_hash: string;
  status: string;
}

function extractTokenFromInviteUrl(inviteUrl: string): string {
  const parsed = new URL(inviteUrl);
  const token = parsed.searchParams.get('token');
  if (!token) {
    throw new Error(`Missing token in inviteUrl: ${inviteUrl}`);
  }
  return token;
}

describe('Workspace Team Management & Invitations Integration', () => {
  beforeAll(async () => {
    await ensureTestDatabaseSchema();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  it('creates hashed invitations, prevents duplicates, and supports one-time acceptance', async () => {
    const owner = await registerTestAccount({
      fullName: 'Alice Owner',
      email: 'alice@company.test',
      password: 'OwnerPass123',
      workspaceName: 'Acme Corp',
    });

    const bob = await registerTestAccount({
      fullName: 'Bob Teammate',
      email: 'bob@company.test',
      password: 'BobPass123',
      workspaceName: 'Bob Personal',
    });

    const inviteRes = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'bob@company.test', role: 'member' })
      .expect(201);

    const { invitation, inviteUrl, invitePath } = inviteRes.body.data;
    expect(invitation.email).toBe('bob@company.test');
    expect(invitation.role).toBe('member');
    expect(invitation.status).toBe('pending');
    expect(invitePath).toContain('/invitations/accept?token=');

    const rawToken = extractTokenFromInviteUrl(inviteUrl);
    const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    // Only hashed token is stored in DB
    const [dbRows] = await pool.query<InvitationTokenRow[]>(
      'SELECT id, token_hash, status FROM workspace_invitations WHERE id = ?',
      [invitation.id]
    );
    expect(dbRows).toHaveLength(1);
    expect(dbRows[0]?.token_hash).toBe(expectedHash);
    expect(dbRows[0]?.token_hash).not.toBe(rawToken);

    // Listing invitations never exposes token_hash or raw token
    const listInvites = await owner.agent.get('/api/team/invitations').expect(200);
    expect(listInvites.body.data).toHaveLength(1);
    expect(listInvites.body.data[0].token_hash).toBeUndefined();
    expect(JSON.stringify(listInvites.body.data)).not.toContain(rawToken);

    // Duplicate active invitation rejected
    const dupInvite = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'bob@company.test', role: 'admin' })
      .expect(409);
    expect(dupInvite.body.error.code).toBe('INVITATION_ALREADY_EXISTS');

    // Preview shows valid invitation
    const previewRes = await request(app)
      .get('/api/invitations/preview')
      .query({ token: rawToken })
      .expect(200);
    expect(previewRes.body.data.valid).toBe(true);
    expect(previewRes.body.data.workspaceName).toBe('Acme Corp');
    expect(previewRes.body.data.role).toBe('member');

    // Unauthenticated accept rejected
    await request(app)
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: rawToken })
      .expect(401);

    // Wrong-email user cannot accept Bob's invitation
    const wrongUser = await registerTestAccount({
      fullName: 'Eve Intruder',
      email: 'eve@other.test',
      password: 'EvePass123',
    });
    const mismatchRes = await wrongUser.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: rawToken })
      .expect(403);
    expect(mismatchRes.body.error.code).toBe('INVITATION_EMAIL_MISMATCH');

    // Bob accepts the invitation
    const acceptRes = await bob.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: rawToken })
      .expect(200);
    expect(acceptRes.body.data.membershipCreated).toBe(true);
    expect(acceptRes.body.data.workspace.id).toBe(owner.workspaceId);
    expect(acceptRes.body.data.workspace.role).toBe('member');

    // Reusing the accepted token is rejected (410)
    const reuseRes = await bob.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: rawToken })
      .expect(410);
    expect(reuseRes.body.error.code).toBe('INVITATION_ALREADY_USED');

    // Inviting an already-joined member is rejected (409)
    const alreadyMemberRes = await owner.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ email: 'bob@company.test', role: 'admin' })
      .expect(409);
    expect(alreadyMemberRes.body.error.code).toBe('ALREADY_WORKSPACE_MEMBER');

    // Members list shows Alice and Bob
    const membersRes = await owner.agent.get('/api/team/members').expect(200);
    expect(membersRes.body.data).toHaveLength(2);
  });

  it('rejects invalid, revoked, and expired invitation tokens', async () => {
    const owner = await registerTestAccount({
      fullName: 'Owner User',
      email: 'owner-tok@company.test',
      password: 'OwnerPass123',
    });

    const target = await registerTestAccount({
      fullName: 'Target User',
      email: 'target-tok@company.test',
      password: 'TargetPass123',
    });

    // Invalid token
    await request(app)
      .get('/api/invitations/preview')
      .query({ token: 'nonexistent-token-minimum-length-check' })
      .expect(404);

    await target.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: 'nonexistent-token-minimum-length-check' })
      .expect(404);

    // Revoked token
    const inv1 = (
      await owner.agent
        .post('/api/team/invitations')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ email: 'target-tok@company.test', role: 'viewer' })
        .expect(201)
    ).body.data;
    const token1 = extractTokenFromInviteUrl(inv1.inviteUrl);

    await owner.agent
      .delete(`/api/team/invitations/${inv1.invitation.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(200);

    const revokedAccept = await target.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: token1 })
      .expect(410);
    expect(revokedAccept.body.error.code).toBe('INVITATION_REVOKED');

    // Expired token
    const inv2 = (
      await owner.agent
        .post('/api/team/invitations')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ email: 'target-tok@company.test', role: 'member' })
        .expect(201)
    ).body.data;
    const token2 = extractTokenFromInviteUrl(inv2.inviteUrl);

    await pool.query(
      `UPDATE workspace_invitations SET expires_at = '2020-01-01 00:00:00' WHERE id = ?`,
      [inv2.invitation.id]
    );

    const expiredPreview = await request(app)
      .get('/api/invitations/preview')
      .query({ token: token2 })
      .expect(200);
    expect(expiredPreview.body.data.valid).toBe(false);
    expect(expiredPreview.body.data.status).toBe('expired');

    const expiredAccept = await target.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: token2 })
      .expect(410);
    expect(expiredAccept.body.error.code).toBe('INVITATION_EXPIRED');
  });

  it('enforces role authorization, cross-workspace isolation, last owner protection, and member removal', async () => {
    const owner = await registerTestAccount({
      fullName: 'Primary Owner',
      email: 'primary-owner@company.test',
      password: 'OwnerPass123',
      workspaceName: 'Primary Corp',
    });

    const admin = await registerTestAccount({
      fullName: 'Admin User',
      email: 'admin@company.test',
      password: 'AdminPass123',
    });

    const viewer = await registerTestAccount({
      fullName: 'Viewer User',
      email: 'viewer@company.test',
      password: 'ViewerPass123',
    });

    const outsider = await registerTestAccount({
      fullName: 'Outsider Owner',
      email: 'outsider@other.test',
      password: 'OutsiderPass123',
      workspaceName: 'Other Corp',
    });

    // Last owner cannot be downgraded or removed
    const downgradeLastOwner = await owner.agent
      .patch(`/api/team/members/${owner.userId}/role`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ role: 'admin' })
      .expect(400);
    expect(downgradeLastOwner.body.error.code).toBe('LAST_OWNER_PROTECTED');

    const removeLastOwner = await owner.agent
      .delete(`/api/team/members/${owner.userId}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(400);
    expect(removeLastOwner.body.error.code).toBe('LAST_OWNER_PROTECTED');

    // Invite and accept Admin and Viewer
    const adminInv = (
      await owner.agent
        .post('/api/team/invitations')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ email: 'admin@company.test', role: 'admin' })
        .expect(201)
    ).body.data;
    await admin.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: extractTokenFromInviteUrl(adminInv.inviteUrl) })
      .expect(200);

    const viewerInv = (
      await owner.agent
        .post('/api/team/invitations')
        .set('Origin', TEST_FRONTEND_ORIGIN)
        .send({ email: 'viewer@company.test', role: 'viewer' })
        .expect(201)
    ).body.data;
    await viewer.agent
      .post('/api/invitations/accept')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ token: extractTokenFromInviteUrl(viewerInv.inviteUrl) })
      .expect(200);

    // Cross-workspace isolation checks
    await outsider.agent
      .get('/api/team/members')
      .set('X-Workspace-Id', String(owner.workspaceId))
      .expect(403);

    await outsider.agent
      .delete(`/api/team/invitations/${adminInv.invitation.id}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .expect(404);

    // Viewer can list members, but cannot manage team or invitations
    await viewer.agent
      .get('/api/team/members')
      .set('X-Workspace-Id', String(owner.workspaceId))
      .expect(200);

    await viewer.agent
      .get('/api/team/invitations')
      .set('X-Workspace-Id', String(owner.workspaceId))
      .expect(403);

    await viewer.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .send({ email: 'blocked@company.test', role: 'member' })
      .expect(403);

    // Admin cannot promote to owner, modify an owner, or remove an owner
    await admin.agent
      .post('/api/team/invitations')
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .send({ email: 'another-owner@company.test', role: 'owner' })
      .expect(403);

    await admin.agent
      .patch(`/api/team/members/${viewer.userId}/role`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .send({ role: 'owner' })
      .expect(403);

    await admin.agent
      .patch(`/api/team/members/${owner.userId}/role`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .send({ role: 'member' })
      .expect(403);

    await admin.agent
      .delete(`/api/team/members/${owner.userId}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .expect(403);

    // Admin CAN change Viewer to Member
    const promotedToMember = await admin.agent
      .patch(`/api/team/members/${viewer.userId}/role`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .send({ role: 'member' })
      .expect(200);
    expect(promotedToMember.body.data.role).toBe('member');

    // Owner promotes Admin to second Owner; now original Owner can be downgraded
    await owner.agent
      .patch(`/api/team/members/${admin.userId}/role`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .send({ role: 'owner' })
      .expect(200);

    await admin.agent
      .patch(`/api/team/members/${owner.userId}/role`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .send({ role: 'admin' })
      .expect(200);

    // Remaining single owner (admin) is still protected
    await admin.agent
      .delete(`/api/team/members/${admin.userId}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .expect(400);

    // Removing viewer revokes their access to the workspace
    await admin.agent
      .delete(`/api/team/members/${viewer.userId}`)
      .set('Origin', TEST_FRONTEND_ORIGIN)
      .set('X-Workspace-Id', String(owner.workspaceId))
      .expect(200);

    await viewer.agent
      .get('/api/team/members')
      .set('X-Workspace-Id', String(owner.workspaceId))
      .expect(403);
  });
});
