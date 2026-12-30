import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const rawRedirect = searchParams.get('redirect');
  const safeRedirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedWorkspace = workspaceName.trim();

    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }

    if (!trimmedEmail) {
      setError('Email address is required.');
      return;
    }

    if (
      password.length < 8 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/\d/.test(password)
    ) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, and a number.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
        ...(trimmedWorkspace ? { workspaceName: trimmedWorkspace } : {}),
      });
      navigate(safeRedirect, { replace: true });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to create account.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const loginHref = rawRedirect
    ? `/login?redirect=${encodeURIComponent(rawRedirect)}`
    : '/login';

  return (
    <div className="auth-page">
      <div className="hero-block">
        <h1>Create your LinkForge account</h1>
        <p className="subtitle">
          Set up your account and company workspace in one step.
        </p>
      </div>

      <section className="auth-card" aria-label="Registration form">
        <form
          className="shortener-form"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          noValidate
        >
          <div className="form-field">
            <label htmlFor="register-fullname">Full Name</label>
            <input
              id="register-fullname"
              type="text"
              autoComplete="name"
              placeholder="Jane Doe"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="register-email">Work Email</label>
            <input
              id="register-email"
              type="email"
              autoComplete="email"
              placeholder="jane@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="register-password">Password</label>
            <input
              id="register-password"
              type="password"
              autoComplete="new-password"
              placeholder="Min. 8 chars with upper, lower & number"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="register-workspace">
              Workspace Name <span className="optional-label">(optional)</span>
            </label>
            <input
              id="register-workspace"
              type="text"
              placeholder="Acme Marketing"
              value={workspaceName}
              onChange={(event) => setWorkspaceName(event.target.value)}
              disabled={isSubmitting}
            />
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div className="form-actions">
            <button
              type="submit"
              className="primary-button"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating account...' : 'Create Account'}
            </button>
          </div>
        </form>

        <p className="auth-switch">
          Already have an account? <Link to={loginHref}>Sign in</Link>
        </p>
      </section>
    </div>
  );
}
