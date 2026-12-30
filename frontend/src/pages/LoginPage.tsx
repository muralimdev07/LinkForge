import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

interface LocationState {
  from?: { pathname?: string; search?: string };
}

function resolveSafeRedirect(
  redirectParam: string | null,
  state: LocationState | null
): string {
  if (redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')) {
    return redirectParam;
  }
  const fromPath = state?.from?.pathname;
  if (fromPath && fromPath.startsWith('/') && !fromPath.startsWith('//')) {
    return `${fromPath}${state?.from?.search ?? ''}`;
  }
  return '/';
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const rawRedirect = searchParams.get('redirect');
  const redirectTo = resolveSafeRedirect(
    rawRedirect,
    location.state as LocationState | null
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      await login({ email: trimmedEmail, password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to sign in. Please try again.';
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  const registerHref = rawRedirect
    ? `/register?redirect=${encodeURIComponent(rawRedirect)}`
    : '/register';

  return (
    <div className="auth-page">
      <div className="hero-block">
        <h1>Sign in to LinkForge</h1>
        <p className="subtitle">Access your workspace links, campaigns, and team.</p>
      </div>

      <section className="auth-card" aria-label="Sign in form">
        <form
          className="shortener-form"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          noValidate
        >
          <div className="form-field">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isSubmitting}
              required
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
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>
          </div>
        </form>

        <p className="auth-switch">
          Need a workspace account? <Link to={registerHref}>Create one</Link>
        </p>
      </section>
    </div>
  );
}
