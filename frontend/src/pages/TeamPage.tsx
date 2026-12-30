import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useTeam } from '../hooks/useTeam';
import type { WorkspaceRole } from '../types/auth.types';
import type { EmailDeliveryStatus } from '../types/team.types';

function formatEmailDeliveryLabel(status: EmailDeliveryStatus): string {
  if (status === 'sent') return 'Email Sent';
  if (status === 'failed') return 'Email Failed';
  return 'Email Not Sent';
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function TeamPage() {
  const { user, activeWorkspace } = useAuth();
  const {
    members,
    invitations,
    canManageTeam,
    isOwner,
    isLoading,
    error,
    lastCreatedInvite,
    inviteMember,
    resendInviteEmail,
    revokeInvite,
    changeRole,
    removeMember,
    refresh,
  } = useTeam();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('member');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [isInviting, setIsInviting] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [resendingId, setResendingId] = useState<number | null>(null);
  const [resendFeedback, setResendFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<number | null>(null);
  const [removingUserId, setRemovingUserId] = useState<number | null>(null);
  const [revokingId, setRevokingId] = useState<number | null>(null);

  const ownerCount = useMemo(
    () => members.filter((m) => m.role === 'owner').length,
    [members]
  );

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isInviting) return;
    setInviteError(null);
    setResendFeedback(null);

    const trimmedEmail = inviteEmail.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setInviteError('Please enter a valid teammate email address.');
      return;
    }

    setIsInviting(true);
    try {
      await inviteMember({ email: trimmedEmail, role: inviteRole });
      setInviteEmail('');
      setInviteRole('member');
      setCopiedInvite(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to create invitation.';
      setInviteError(message);
    } finally {
      setIsInviting(false);
    }
  }

  async function handleResendInvitationEmail(id: number, email: string) {
    if (resendingId !== null) return;
    setResendFeedback(null);
    setResendingId(id);
    try {
      const result = await resendInviteEmail(id);
      if (result.emailDelivery.sent) {
        setResendFeedback({
          type: 'success',
          message: `Invitation email resent to ${email}.`,
        });
      } else {
        setResendFeedback({
          type: 'error',
          message:
            result.emailDelivery.errorMessage ??
            'Invitation email could not be delivered.',
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to resend invitation email.';
      setResendFeedback({ type: 'error', message });
    } finally {
      setResendingId(null);
    }
  }

  async function handleCopyInviteLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
    }
  }

  async function handleRoleChange(userId: number, role: WorkspaceRole) {
    setUpdatingUserId(userId);
    try {
      await changeRole(userId, role);
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleConfirmRemove(userId: number) {
    setRemovingUserId(userId);
    try {
      const ok = await removeMember(userId);
      if (ok) {
        setConfirmRemoveUserId(null);
      }
    } finally {
      setRemovingUserId(null);
    }
  }

  async function handleRevokeInvite(id: number) {
    setRevokingId(id);
    try {
      await revokeInvite(id);
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="team-page">
      <div className="page-header-row">
        <div className="hero-block">
          <h1>Team Management</h1>
          <p className="subtitle">
            Manage members, roles, and invitations for{' '}
            <strong>{activeWorkspace?.name ?? 'your workspace'}</strong>.
          </p>
        </div>

        <div className="header-badges">
          {activeWorkspace && (
            <span className={`role-pill role-${activeWorkspace.role}`}>
              Your role: {activeWorkspace.role}
            </span>
          )}
          {!canManageTeam && (
            <span className="readonly-pill">Read-only team view</span>
          )}
        </div>
      </div>

      {canManageTeam && (
        <section className="shortener-card" aria-label="Invite team member">
          <div className="section-card-head">
            <div>
              <h2 className="card-subheading">Invite a Teammate</h2>
              <p className="section-caption">
                Send a secure, one-time workspace invitation email or copy the
                fallback link (valid for 7 days).
              </p>
            </div>
          </div>

          <form
            className="shortener-form"
            onSubmit={(event) => {
              void handleInviteSubmit(event);
            }}
            noValidate
          >
            <div className="form-grid-invite">
              <div className="form-field">
                <label htmlFor="invite-email">Teammate Email</label>
                <input
                  id="invite-email"
                  type="email"
                  placeholder="colleague@company.com"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  disabled={isInviting}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="invite-role">Role</label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(event) =>
                    setInviteRole(event.target.value as WorkspaceRole)
                  }
                  disabled={isInviting}
                >
                  {isOwner && <option value="owner">Owner</option>}
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                  <option value="viewer">Viewer</option>
                </select>
              </div>
            </div>

            {inviteError && (
              <div className="form-error" role="alert">
                {inviteError}
              </div>
            )}

            <div className="form-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={isInviting}
              >
                {isInviting ? 'Sending Invitation...' : 'Send Invitation'}
              </button>
            </div>
          </form>

          {lastCreatedInvite && (
            <div
              className={`invite-result-banner ${
                lastCreatedInvite.emailDelivery.status === 'failed'
                  ? 'invite-banner-failed'
                  : ''
              }`}
              role="status"
            >
              <div className="result-header">
                <span
                  className={`email-status-pill email-${lastCreatedInvite.emailDelivery.status.replace('_', '-')}`}
                >
                  {formatEmailDeliveryLabel(lastCreatedInvite.emailDelivery.status)}
                </span>
                <span className="result-title">
                  For {lastCreatedInvite.invitation.email} (
                  {lastCreatedInvite.invitation.role})
                </span>
              </div>
              <div className="result-url-row">
                <code className="invite-url-code">
                  {lastCreatedInvite.inviteUrl}
                </code>
                <button
                  type="button"
                  className="copy-button"
                  onClick={() => {
                    void handleCopyInviteLink(lastCreatedInvite.inviteUrl);
                  }}
                >
                  {copiedInvite ? 'Copied!' : 'Copy Invitation Link'}
                </button>
              </div>
              {lastCreatedInvite.emailDelivery.sent ? (
                <p className="result-original-url">
                  Invitation email sent via Resend to{' '}
                  <strong>{lastCreatedInvite.invitation.email}</strong> (expires{' '}
                  {new Date(lastCreatedInvite.invitation.expiresAt).toLocaleString()}).
                  You can also copy the link above as a manual backup.
                </p>
              ) : lastCreatedInvite.emailDelivery.status === 'failed' ? (
                <p className="invite-error-note">
                  Invitation created, but email delivery failed:{' '}
                  {lastCreatedInvite.emailDelivery.errorMessage ??
                    'Provider error.'}{' '}
                  Share the link manually above or use Resend Email below.
                </p>
              ) : (
                <p className="result-original-url">
                  {lastCreatedInvite.emailDelivery.errorMessage ??
                    'Email delivery is not configured on this server.'}{' '}
                  Share the link above directly with your teammate (expires{' '}
                  {new Date(lastCreatedInvite.invitation.expiresAt).toLocaleString()}).
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      <section className="links-section" aria-label="Workspace members">
        <div className="links-section-header">
          <div>
            <h2>Workspace Members</h2>
            <p className="section-caption">
              {members.length} {members.length === 1 ? 'member' : 'members'} in this
              workspace
            </p>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              void refresh();
            }}
            disabled={isLoading}
          >
            {isLoading ? 'Loading...' : 'Refresh'}
          </button>
        </div>

        {isLoading && members.length === 0 ? (
          <div className="empty-state">Loading workspace members...</div>
        ) : members.length === 0 ? (
          <div className="empty-state">No members found in this workspace.</div>
        ) : (
          <div className="links-list">
            {members.map((member) => {
              const isSelf = member.userId === user?.id;
              const isLastOwner = member.role === 'owner' && ownerCount <= 1;
              const canModifyTarget =
                canManageTeam &&
                !(member.role === 'owner' && !isOwner) &&
                !isLastOwner;
              const isConfirming = confirmRemoveUserId === member.userId;

              return (
                <article key={member.userId} className="link-item-card member-card">
                  <div className="member-identity">
                    <div className="avatar-circle" aria-hidden="true">
                      {getInitials(member.fullName)}
                    </div>
                    <div className="link-item-main">
                      <div className="link-item-top">
                        <strong className="link-item-title">
                          {member.fullName}
                        </strong>
                        {isSelf && <span className="self-pill">You</span>}
                        <span className={`role-pill role-${member.role}`}>
                          {member.role}
                        </span>
                        {!member.isActive && (
                          <span className="status-badge status-disconnected">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className="link-original-url">{member.email}</p>
                      <p className="link-meta">
                        Joined {new Date(member.joinedAt).toLocaleDateString()}
                        {isLastOwner ? ' · Protected last owner' : ''}
                      </p>
                    </div>
                  </div>

                  {canManageTeam && (
                    <div className="link-item-actions member-actions">
                      <select
                        aria-label={`Role for ${member.fullName}`}
                        className="filter-select"
                        value={member.role}
                        disabled={
                          !canModifyTarget || updatingUserId === member.userId
                        }
                        title={
                          isLastOwner
                            ? 'The last owner cannot be downgraded'
                            : member.role === 'owner' && !isOwner
                              ? 'Only owners can modify an owner'
                              : 'Change member role'
                        }
                        onChange={(event) => {
                          void handleRoleChange(
                            member.userId,
                            event.target.value as WorkspaceRole
                          );
                        }}
                      >
                        {(isOwner || member.role === 'owner') && (
                          <option value="owner">Owner</option>
                        )}
                        <option value="admin">Admin</option>
                        <option value="member">Member</option>
                        <option value="viewer">Viewer</option>
                      </select>

                      {isConfirming ? (
                        <div className="confirm-remove-group">
                          <button
                            type="button"
                            className="danger-button"
                            disabled={removingUserId === member.userId}
                            onClick={() => {
                              void handleConfirmRemove(member.userId);
                            }}
                          >
                            {removingUserId === member.userId
                              ? 'Removing...'
                              : 'Confirm Remove'}
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={removingUserId === member.userId}
                            onClick={() => setConfirmRemoveUserId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="danger-button"
                          disabled={!canModifyTarget}
                          title={
                            isLastOwner
                              ? 'The last owner cannot be removed'
                              : member.role === 'owner' && !isOwner
                                ? 'Only owners can remove an owner'
                                : 'Remove member'
                          }
                          onClick={() => setConfirmRemoveUserId(member.userId)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {canManageTeam && (
        <section className="links-section invitations-section" aria-label="Workspace invitations">
          <div className="links-section-header">
            <div>
              <h2>Invitations</h2>
              <p className="section-caption">
                {invitations.length}{' '}
                {invitations.length === 1 ? 'invitation' : 'invitations'} recorded
              </p>
            </div>
          </div>

          {resendFeedback && (
            <div
              className={
                resendFeedback.type === 'success' ? 'form-success' : 'form-error'
              }
              role={resendFeedback.type === 'error' ? 'alert' : 'status'}
            >
              {resendFeedback.message}
            </div>
          )}

          {invitations.length === 0 ? (
            <div className="empty-state">
              No invitations have been sent for this workspace yet.
            </div>
          ) : (
            <div className="links-list">
              {invitations.map((invite) => (
                <article key={invite.id} className="link-item-card">
                  <div className="link-item-main">
                    <div className="link-item-top">
                      <strong className="link-item-title">{invite.email}</strong>
                      <span className={`role-pill role-${invite.role}`}>
                        {invite.role}
                      </span>
                      <span className={`invite-status-pill invite-${invite.status}`}>
                        {invite.status}
                      </span>
                      <span
                        className={`email-status-pill email-${invite.emailStatus.replace('_', '-')}`}
                      >
                        {formatEmailDeliveryLabel(invite.emailStatus)}
                      </span>
                    </div>
                    <p className="link-meta">
                      Invited by {invite.invitedByName} · Expires{' '}
                      {new Date(invite.expiresAt).toLocaleString()}
                      {invite.emailSentAt
                        ? ` · Email sent ${new Date(invite.emailSentAt).toLocaleString()}`
                        : invite.emailLastAttemptAt
                          ? ` · Last attempt ${new Date(invite.emailLastAttemptAt).toLocaleString()}`
                          : ''}
                      {invite.acceptedAt
                        ? ` · Accepted ${new Date(invite.acceptedAt).toLocaleString()}`
                        : ''}
                    </p>
                    {invite.emailStatus === 'failed' && invite.emailError && (
                      <p className="invite-error-note">
                        Email delivery error: {invite.emailError}
                      </p>
                    )}
                  </div>

                  {invite.status === 'pending' && (
                    <div className="link-item-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={
                          resendingId !== null || revokingId === invite.id
                        }
                        onClick={() => {
                          void handleResendInvitationEmail(invite.id, invite.email);
                        }}
                      >
                        {resendingId === invite.id ? 'Sending...' : 'Resend Email'}
                      </button>
                      <button
                        type="button"
                        className="danger-button"
                        disabled={
                          revokingId === invite.id || resendingId === invite.id
                        }
                        onClick={() => {
                          void handleRevokeInvite(invite.id);
                        }}
                      >
                        {revokingId === invite.id ? 'Revoking...' : 'Revoke'}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
