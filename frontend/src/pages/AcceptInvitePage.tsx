import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { acceptInvitation, previewInvitation } from '../services/teamService';
import type { InvitationPreviewData } from '../types/team.types';

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';

  const { user, isAuthenticated, isHydrating, refreshSession } = useAuth();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<InvitationPreviewData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(token));
  const [error, setError] = useState<string | null>(
    token ? null : 'Invitation token is missing from the URL.'
  );
  const [isAccepting, setIsAccepting] = useState<boolean>(false);

  useEffect(() => {
    if (!token) {
      return;
    }

    let isMounted = true;

    previewInvitation(token)
      .then((data) => {
        if (!isMounted) return;
        setPreview(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const message =
          err instanceof Error ? err.message : 'Unable to verify invitation.';
        setError(message);
        setPreview(null);
      })
      .finally(() => {
        if (!isMounted) return;
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [token]);

  async function handleAccept() {
    if (!token) return;
    setError(null);
    setIsAccepting(true);
    try {
      const result = await acceptInvitation(token);
      await refreshSession(result.workspace.id);
      navigate('/', { replace: true });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to accept invitation.';
      setError(message);
    } finally {
      setIsAccepting(false);
    }
  }

  const returnPath = `/invitations/accept?token=${encodeURIComponent(token)}`;
  const encodedReturn = encodeURIComponent(returnPath);

  return (
    <div className="auth-page">
      <div className="hero-block">
        <h1>Workspace Invitation</h1>
        <p className="subtitle">
          Join a LinkForge team workspace to collaborate on links and campaigns.
        </p>
      </div>

      <section className="auth-card" aria-label="Workspace invitation details">
        {isLoading || isHydrating ? (
          <div className="empty-state">Verifying invitation...</div>
        ) : error && !preview ? (
          <div className="shortener-form">
            <div className="form-error" role="alert">
              {error}
            </div>
            <Link to="/" className="secondary-button action-link-button">
              Go to Dashboard
            </Link>
          </div>
        ) : preview ? (
          <div className="shortener-form">
            <div className="invite-preview-box">
              <div className="link-item-top">
                <strong className="link-item-title">{preview.workspaceName}</strong>
                <span className={`role-pill role-${preview.role}`}>
                  Role: {preview.role}
                </span>
                <span className={`invite-status-pill invite-${preview.status}`}>
                  {preview.status}
                </span>
              </div>
              <p className="link-meta">
                Expires {new Date(preview.expiresAt).toLocaleString()}
              </p>
            </div>

            {!preview.valid && (
              <div className="form-error" role="alert">
                This invitation is {preview.status} and can no longer be accepted.
              </div>
            )}

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            {preview.valid && isAuthenticated && user && (
              <>
                <p className="subtitle">
                  Signed in as <strong>{user.email}</strong>.
                </p>
                <div className="form-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={isAccepting}
                    onClick={() => {
                      void handleAccept();
                    }}
                  >
                    {isAccepting ? 'Joining Workspace...' : 'Accept Invitation'}
                  </button>
                </div>
              </>
            )}

            {preview.valid && !isAuthenticated && (
              <div className="invite-auth-actions">
                <p className="subtitle">
                  Sign in or register using the invited email address to accept.
                </p>
                <div className="modal-actions">
                  <Link
                    to={`/login?redirect=${encodedReturn}`}
                    className="primary-button action-link-button"
                  >
                    Sign In
                  </Link>
                  <Link
                    to={`/register?redirect=${encodedReturn}`}
                    className="secondary-button action-link-button"
                  >
                    Create Account
                  </Link>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
