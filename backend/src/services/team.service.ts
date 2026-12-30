import crypto from 'node:crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/database.js';
import { frontendBaseUrl } from '../config/env.js';
import type {
  EmailDeliveryStatus,
  InvitationStatus,
  WorkspaceRole,
} from '../types/database.types.js';
import type {
  AcceptedInvitationData,
  CreatedInvitationData,
  CreateInvitationInput,
  EffectiveInvitationStatus,
  EmailDeliverySummary,
  InvitationDto,
  InvitationPreviewData,
  ResendInvitationEmailData,
  TeamMemberDto,
} from '../types/team.types.js';
import { AppError } from '../utils/appError.js';
import {
  isTransactionalEmailConfigured,
  sendWorkspaceInvitationEmail,
} from './email.service.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface MemberRow extends RowDataPacket {
  user_id: number;
  email: string;
  full_name: string;
  role: WorkspaceRole;
  is_active: number;
  joined_at: Date;
}

interface InvitationRow extends RowDataPacket {
  id: number;
  workspace_id: number;
  email: string;
  role: WorkspaceRole;
  status: InvitationStatus;
  email_status: EmailDeliveryStatus;
  email_error: string | null;
  email_sent_at: Date | null;
  email_last_attempt_at: Date | null;
  invited_by_name: string;
  workspace_name: string;
  expires_at: Date;
  accepted_at: Date | null;
  created_at: Date;
}

interface ResendInvitationRow extends InvitationRow {
  token_hash: string;
}

interface AcceptInvitationRow extends RowDataPacket {
  id: number;
  workspace_id: number;
  email: string;
  role: WorkspaceRole;
  status: InvitationStatus;
  expires_at: Date;
  workspace_name: string;
  workspace_slug: string;
}

interface CountRow extends RowDataPacket {
  cnt: number;
}

interface MembershipRoleRow extends RowDataPacket {
  role: WorkspaceRole;
}

function hashInvitationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function computeEffectiveStatus(
  status: InvitationStatus,
  expiresAt: Date | string
): EffectiveInvitationStatus {
  if (status === 'pending' && new Date(expiresAt).getTime() <= Date.now()) {
    return 'expired';
  }
  return status;
}

function mapInvitationRow(row: InvitationRow): InvitationDto {
  return {
    id: Number(row.id),
    workspaceId: Number(row.workspace_id),
    email: row.email,
    role: row.role,
    status: computeEffectiveStatus(row.status, row.expires_at),
    emailStatus: row.email_status ?? 'not_sent',
    emailError: row.email_error ?? null,
    emailSentAt: row.email_sent_at
      ? new Date(row.email_sent_at).toISOString()
      : null,
    emailLastAttemptAt: row.email_last_attempt_at
      ? new Date(row.email_last_attempt_at).toISOString()
      : null,
    invitedByName: row.invited_by_name,
    expiresAt: new Date(row.expires_at).toISOString(),
    acceptedAt: row.accepted_at ? new Date(row.accepted_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listWorkspaceMembers(
  workspaceId: number
): Promise<TeamMemberDto[]> {
  const [rows] = await pool.query<MemberRow[]>(
    `SELECT
       u.id AS user_id,
       u.email,
       u.full_name,
       wm.role,
       u.is_active,
       wm.created_at AS joined_at
     FROM workspace_members wm
     INNER JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ?
     ORDER BY FIELD(wm.role, 'owner', 'admin', 'member', 'viewer'), wm.created_at ASC`,
    [workspaceId]
  );

  return rows.map((row) => ({
    userId: Number(row.user_id),
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    isActive: Boolean(row.is_active),
    joinedAt: new Date(row.joined_at).toISOString(),
  }));
}

export async function listWorkspaceInvitations(
  workspaceId: number
): Promise<InvitationDto[]> {
  const [rows] = await pool.query<InvitationRow[]>(
    `SELECT
       wi.id,
       wi.workspace_id,
       wi.email,
       wi.role,
       wi.status,
       wi.email_status,
       wi.email_error,
       wi.email_sent_at,
       wi.email_last_attempt_at,
       u.full_name AS invited_by_name,
       w.name AS workspace_name,
       wi.expires_at,
       wi.accepted_at,
       wi.created_at
     FROM workspace_invitations wi
     INNER JOIN users u ON u.id = wi.invited_by
     INNER JOIN workspaces w ON w.id = wi.workspace_id
     WHERE wi.workspace_id = ?
     ORDER BY wi.created_at DESC, wi.id DESC`,
    [workspaceId]
  );

  return rows.map(mapInvitationRow);
}

async function persistEmailDeliveryResult(
  workspaceId: number,
  invitationId: number,
  delivery: EmailDeliverySummary
): Promise<void> {
  if (!delivery.attemptedAt) {
    return;
  }

  const attemptedAtDate = new Date(delivery.attemptedAt);

  if (delivery.status === 'sent' && delivery.sentAt) {
    await pool.query(
      `UPDATE workspace_invitations
       SET email_status = 'sent',
           email_provider_id = ?,
           email_error = NULL,
           email_sent_at = ?,
           email_last_attempt_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [
        delivery.providerMessageId,
        new Date(delivery.sentAt),
        attemptedAtDate,
        invitationId,
        workspaceId,
      ]
    );
    return;
  }

  if (delivery.status === 'failed') {
    await pool.query(
      `UPDATE workspace_invitations
       SET email_status = 'failed',
           email_provider_id = NULL,
           email_error = ?,
           email_last_attempt_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [delivery.errorMessage, attemptedAtDate, invitationId, workspaceId]
    );
  }
}

async function fetchWorkspaceInvitationById(
  workspaceId: number,
  invitationId: number
): Promise<InvitationRow | undefined> {
  const [rows] = await pool.query<InvitationRow[]>(
    `SELECT
       wi.id,
       wi.workspace_id,
       wi.email,
       wi.role,
       wi.status,
       wi.email_status,
       wi.email_error,
       wi.email_sent_at,
       wi.email_last_attempt_at,
       u.full_name AS invited_by_name,
       w.name AS workspace_name,
       wi.expires_at,
       wi.accepted_at,
       wi.created_at
     FROM workspace_invitations wi
     INNER JOIN users u ON u.id = wi.invited_by
     INNER JOIN workspaces w ON w.id = wi.workspace_id
     WHERE wi.id = ? AND wi.workspace_id = ?
     LIMIT 1`,
    [invitationId, workspaceId]
  );

  return rows[0];
}

export async function createWorkspaceInvitation(
  workspaceId: number,
  actorUserId: number,
  actorRole: WorkspaceRole,
  input: CreateInvitationInput
): Promise<CreatedInvitationData> {
  if (input.role === 'owner' && actorRole !== 'owner') {
    throw new AppError(
      'Only workspace owners can invite another owner',
      403,
      'INSUFFICIENT_ROLE'
    );
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashInvitationToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existingMembers] = await connection.query<RowDataPacket[]>(
      `SELECT wm.id
       FROM workspace_members wm
       INNER JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = ? AND u.email = ?
       LIMIT 1
       FOR UPDATE`,
      [workspaceId, normalizedEmail]
    );

    if (existingMembers.length > 0) {
      throw new AppError(
        'This user is already a member of the workspace',
        409,
        'ALREADY_WORKSPACE_MEMBER'
      );
    }

    const [activeInvites] = await connection.query<RowDataPacket[]>(
      `SELECT id
       FROM workspace_invitations
       WHERE workspace_id = ?
         AND email = ?
         AND status = 'pending'
         AND expires_at > NOW()
       LIMIT 1
       FOR UPDATE`,
      [workspaceId, normalizedEmail]
    );

    if (activeInvites.length > 0) {
      throw new AppError(
        'An active invitation already exists for this email in the workspace',
        409,
        'INVITATION_ALREADY_EXISTS'
      );
    }

    const [insertResult] = await connection.query<ResultSetHeader>(
      `INSERT INTO workspace_invitations (
        workspace_id,
        invited_by,
        email,
        role,
        token_hash,
        status,
        expires_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      [workspaceId, actorUserId, normalizedEmail, input.role, tokenHash, expiresAt]
    );

    const [rows] = await connection.query<InvitationRow[]>(
      `SELECT
         wi.id,
         wi.workspace_id,
         wi.email,
         wi.role,
         wi.status,
         wi.email_status,
         wi.email_error,
         wi.email_sent_at,
         wi.email_last_attempt_at,
         u.full_name AS invited_by_name,
         w.name AS workspace_name,
         wi.expires_at,
         wi.accepted_at,
         wi.created_at
       FROM workspace_invitations wi
       INNER JOIN users u ON u.id = wi.invited_by
       INNER JOIN workspaces w ON w.id = wi.workspace_id
       WHERE wi.id = ?
       LIMIT 1`,
      [insertResult.insertId]
    );

    await connection.commit();

    const createdRow = rows[0];
    if (!createdRow) {
      throw new AppError(
        'Failed to load created invitation',
        500,
        'INVITATION_LOAD_FAILED'
      );
    }

    const invitePath = `/invitations/accept?token=${encodeURIComponent(rawToken)}`;
    const inviteUrl = `${frontendBaseUrl}${invitePath}`;

    const emailDelivery = await sendWorkspaceInvitationEmail({
      invitationId: Number(createdRow.id),
      workspaceId,
      toEmail: createdRow.email,
      workspaceName: createdRow.workspace_name,
      inviterName: createdRow.invited_by_name,
      role: createdRow.role,
      inviteUrl,
      expiresAt: createdRow.expires_at,
    });

    await persistEmailDeliveryResult(
      workspaceId,
      Number(createdRow.id),
      emailDelivery
    );

    const updatedRow =
      (await fetchWorkspaceInvitationById(workspaceId, Number(createdRow.id))) ??
      createdRow;

    return {
      invitation: mapInvitationRow(updatedRow),
      invitePath,
      inviteUrl,
      emailDelivery,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function resendWorkspaceInvitationEmail(
  workspaceId: number,
  invitationId: number
): Promise<ResendInvitationEmailData> {
  const [rows] = await pool.query<ResendInvitationRow[]>(
    `SELECT
       wi.id,
       wi.workspace_id,
       wi.email,
       wi.role,
       wi.token_hash,
       wi.status,
       wi.email_status,
       wi.email_error,
       wi.email_sent_at,
       wi.email_last_attempt_at,
       u.full_name AS invited_by_name,
       w.name AS workspace_name,
       wi.expires_at,
       wi.accepted_at,
       wi.created_at
     FROM workspace_invitations wi
     INNER JOIN users u ON u.id = wi.invited_by
     INNER JOIN workspaces w ON w.id = wi.workspace_id
     WHERE wi.id = ? AND wi.workspace_id = ?
     LIMIT 1`,
    [invitationId, workspaceId]
  );

  const existing = rows[0];
  if (!existing) {
    throw new AppError('Invitation not found', 404, 'INVITATION_NOT_FOUND');
  }

  if (existing.status === 'accepted') {
    throw new AppError(
      'Accepted invitations cannot be resent',
      410,
      'INVITATION_ALREADY_USED'
    );
  }

  if (existing.status === 'revoked') {
    throw new AppError(
      'Revoked invitations cannot be resent',
      410,
      'INVITATION_REVOKED'
    );
  }

  if (new Date(existing.expires_at).getTime() <= Date.now()) {
    throw new AppError(
      'Expired invitations cannot be resent',
      410,
      'INVITATION_EXPIRED'
    );
  }

  if (!isTransactionalEmailConfigured()) {
    throw new AppError(
      'Transactional email service is not configured. Share the invitation link manually.',
      503,
      'EMAIL_SERVICE_UNAVAILABLE'
    );
  }

  const previousTokenHash = existing.token_hash;
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const nextTokenHash = hashInvitationToken(rawToken);

  const [rotateResult] = await pool.query<ResultSetHeader>(
    `UPDATE workspace_invitations
     SET token_hash = ?
     WHERE id = ?
       AND workspace_id = ?
       AND status = 'pending'
       AND expires_at > NOW()`,
    [nextTokenHash, invitationId, workspaceId]
  );

  if (rotateResult.affectedRows === 0) {
    throw new AppError(
      'Invitation is no longer active for resending',
      410,
      'INVITATION_EXPIRED'
    );
  }

  const inviteUrl = `${frontendBaseUrl}/invitations/accept?token=${encodeURIComponent(
    rawToken
  )}`;

  const emailDelivery = await sendWorkspaceInvitationEmail({
    invitationId,
    workspaceId,
    toEmail: existing.email,
    workspaceName: existing.workspace_name,
    inviterName: existing.invited_by_name,
    role: existing.role,
    inviteUrl,
    expiresAt: existing.expires_at,
  });

  if (emailDelivery.status !== 'sent') {
    // Restore previous token hash so an already-copied fallback link stays valid if resend fails.
    await pool.query(
      `UPDATE workspace_invitations
       SET token_hash = ?
       WHERE id = ? AND workspace_id = ? AND token_hash = ?`,
      [previousTokenHash, invitationId, workspaceId, nextTokenHash]
    );
    await persistEmailDeliveryResult(workspaceId, invitationId, emailDelivery);

    throw new AppError(
      emailDelivery.errorMessage ?? 'Failed to deliver invitation email.',
      502,
      'EMAIL_DELIVERY_FAILED',
      { emailDelivery }
    );
  }

  await persistEmailDeliveryResult(workspaceId, invitationId, emailDelivery);

  const updatedRow = await fetchWorkspaceInvitationById(workspaceId, invitationId);
  if (!updatedRow) {
    throw new AppError('Invitation not found', 404, 'INVITATION_NOT_FOUND');
  }

  return {
    invitation: mapInvitationRow(updatedRow),
    emailDelivery,
  };
}

export async function revokeWorkspaceInvitation(
  workspaceId: number,
  invitationId: number
): Promise<{ id: number; revoked: true }> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, status
     FROM workspace_invitations
     WHERE id = ? AND workspace_id = ?
     LIMIT 1`,
    [invitationId, workspaceId]
  );

  const existing = rows[0] as { id: number; status: InvitationStatus } | undefined;
  if (!existing) {
    throw new AppError('Invitation not found', 404, 'INVITATION_NOT_FOUND');
  }

  if (existing.status !== 'pending') {
    throw new AppError(
      'Only pending invitations can be revoked',
      400,
      'INVITATION_NOT_PENDING'
    );
  }

  await pool.query(
    `UPDATE workspace_invitations
     SET status = 'revoked'
     WHERE id = ? AND workspace_id = ? AND status = 'pending'`,
    [invitationId, workspaceId]
  );

  return { id: invitationId, revoked: true };
}

export async function updateMemberRole(
  workspaceId: number,
  actorRole: WorkspaceRole,
  targetUserId: number,
  newRole: WorkspaceRole
): Promise<TeamMemberDto> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [memberRows] = await connection.query<MembershipRoleRow[]>(
      `SELECT role
       FROM workspace_members
       WHERE workspace_id = ? AND user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [workspaceId, targetUserId]
    );

    const target = memberRows[0];
    if (!target) {
      throw new AppError('Workspace member not found', 404, 'MEMBER_NOT_FOUND');
    }

    if ((target.role === 'owner' || newRole === 'owner') && actorRole !== 'owner') {
      throw new AppError(
        'Only workspace owners can assign or modify owner roles',
        403,
        'INSUFFICIENT_ROLE'
      );
    }

    if (target.role === 'owner' && newRole !== 'owner') {
      const [ownerCountRows] = await connection.query<CountRow[]>(
        `SELECT COUNT(*) AS cnt
         FROM workspace_members
         WHERE workspace_id = ? AND role = 'owner'
         FOR UPDATE`,
        [workspaceId]
      );
      if (Number(ownerCountRows[0]?.cnt ?? 0) <= 1) {
        throw new AppError(
          'Cannot downgrade the last workspace owner',
          400,
          'LAST_OWNER_PROTECTED'
        );
      }
    }

    await connection.query(
      `UPDATE workspace_members
       SET role = ?
       WHERE workspace_id = ? AND user_id = ?`,
      [newRole, workspaceId, targetUserId]
    );

    const [updatedRows] = await connection.query<MemberRow[]>(
      `SELECT
         u.id AS user_id,
         u.email,
         u.full_name,
         wm.role,
         u.is_active,
         wm.created_at AS joined_at
       FROM workspace_members wm
       INNER JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = ? AND wm.user_id = ?
       LIMIT 1`,
      [workspaceId, targetUserId]
    );

    await connection.commit();

    const updated = updatedRows[0];
    if (!updated) {
      throw new AppError('Workspace member not found', 404, 'MEMBER_NOT_FOUND');
    }

    return {
      userId: Number(updated.user_id),
      email: updated.email,
      fullName: updated.full_name,
      role: updated.role,
      isActive: Boolean(updated.is_active),
      joinedAt: new Date(updated.joined_at).toISOString(),
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function removeWorkspaceMember(
  workspaceId: number,
  actorRole: WorkspaceRole,
  targetUserId: number
): Promise<{ userId: number; removed: true }> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [memberRows] = await connection.query<MembershipRoleRow[]>(
      `SELECT role
       FROM workspace_members
       WHERE workspace_id = ? AND user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [workspaceId, targetUserId]
    );

    const target = memberRows[0];
    if (!target) {
      throw new AppError('Workspace member not found', 404, 'MEMBER_NOT_FOUND');
    }

    if (target.role === 'owner' && actorRole !== 'owner') {
      throw new AppError(
        'Only workspace owners can remove an owner',
        403,
        'INSUFFICIENT_ROLE'
      );
    }

    if (target.role === 'owner') {
      const [ownerCountRows] = await connection.query<CountRow[]>(
        `SELECT COUNT(*) AS cnt
         FROM workspace_members
         WHERE workspace_id = ? AND role = 'owner'
         FOR UPDATE`,
        [workspaceId]
      );
      if (Number(ownerCountRows[0]?.cnt ?? 0) <= 1) {
        throw new AppError(
          'Cannot remove the last workspace owner',
          400,
          'LAST_OWNER_PROTECTED'
        );
      }
    }

    await connection.query(
      `DELETE FROM workspace_members
       WHERE workspace_id = ? AND user_id = ?`,
      [workspaceId, targetUserId]
    );

    await connection.commit();
    return { userId: targetUserId, removed: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function previewInvitation(
  rawToken: string
): Promise<InvitationPreviewData> {
  const tokenHash = hashInvitationToken(rawToken);

  const [rows] = await pool.query<AcceptInvitationRow[]>(
    `SELECT
       wi.id,
       wi.workspace_id,
       wi.email,
       wi.role,
       wi.status,
       wi.expires_at,
       w.name AS workspace_name,
       w.slug AS workspace_slug
     FROM workspace_invitations wi
     INNER JOIN workspaces w ON w.id = wi.workspace_id
     WHERE wi.token_hash = ?
     LIMIT 1`,
    [tokenHash]
  );

  const row = rows[0];
  if (!row) {
    throw new AppError('Invitation not found or invalid', 404, 'INVITATION_INVALID');
  }

  const effectiveStatus = computeEffectiveStatus(row.status, row.expires_at);

  return {
    valid: effectiveStatus === 'pending',
    status: effectiveStatus,
    workspaceName: row.workspace_name,
    role: row.role,
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}

export async function acceptInvitation(
  rawToken: string,
  acceptingUserId: number,
  acceptingUserEmail: string
): Promise<AcceptedInvitationData> {
  const tokenHash = hashInvitationToken(rawToken);
  const normalizedUserEmail = acceptingUserEmail.trim().toLowerCase();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<AcceptInvitationRow[]>(
      `SELECT
         wi.id,
         wi.workspace_id,
         wi.email,
         wi.role,
         wi.status,
         wi.expires_at,
         w.name AS workspace_name,
         w.slug AS workspace_slug
       FROM workspace_invitations wi
       INNER JOIN workspaces w ON w.id = wi.workspace_id
       WHERE wi.token_hash = ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );

    const invitation = rows[0];
    if (!invitation) {
      throw new AppError(
        'Invitation not found or invalid',
        404,
        'INVITATION_INVALID'
      );
    }

    if (invitation.status === 'accepted') {
      throw new AppError(
        'This invitation has already been accepted',
        410,
        'INVITATION_ALREADY_USED'
      );
    }

    if (invitation.status === 'revoked') {
      throw new AppError(
        'This invitation has been revoked',
        410,
        'INVITATION_REVOKED'
      );
    }

    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      throw new AppError('This invitation has expired', 410, 'INVITATION_EXPIRED');
    }

    if (normalizedUserEmail !== invitation.email.trim().toLowerCase()) {
      throw new AppError(
        'This invitation was issued for a different email address',
        403,
        'INVITATION_EMAIL_MISMATCH'
      );
    }

    const [existingMember] = await connection.query<RowDataPacket[]>(
      `SELECT id
       FROM workspace_members
       WHERE workspace_id = ? AND user_id = ?
       LIMIT 1
       FOR UPDATE`,
      [invitation.workspace_id, acceptingUserId]
    );

    if (existingMember.length > 0) {
      throw new AppError(
        'You are already a member of this workspace',
        409,
        'ALREADY_WORKSPACE_MEMBER'
      );
    }

    await connection.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES (?, ?, ?)`,
      [invitation.workspace_id, acceptingUserId, invitation.role]
    );

    await connection.query(
      `UPDATE workspace_invitations
       SET status = 'accepted',
           accepted_by = ?,
           accepted_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [acceptingUserId, invitation.id]
    );

    await connection.commit();

    return {
      workspace: {
        id: Number(invitation.workspace_id),
        name: invitation.workspace_name,
        slug: invitation.workspace_slug,
        role: invitation.role,
      },
      membershipCreated: true,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
