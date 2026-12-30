import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function ProtectedRoute() {
  const { isAuthenticated, isHydrating, activeWorkspace } = useAuth();
  const location = useLocation();

  if (isHydrating) {
    return (
      <div className="auth-loading" role="status">
        Checking authentication...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet key={activeWorkspace?.id ?? 'no-workspace'} />;
}
