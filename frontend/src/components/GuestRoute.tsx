import { Navigate, Outlet, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function GuestRoute() {
  const { isAuthenticated, isHydrating } = useAuth();
  const [searchParams] = useSearchParams();

  if (isHydrating) {
    return (
      <div className="auth-loading" role="status">
        Checking authentication...
      </div>
    );
  }

  if (isAuthenticated) {
    const redirectParam = searchParams.get('redirect');
    const safeTarget =
      redirectParam &&
      redirectParam.startsWith('/') &&
      !redirectParam.startsWith('//')
        ? redirectParam
        : '/';
    return <Navigate to={safeTarget} replace />;
  }

  return <Outlet />;
}
