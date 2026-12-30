import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAppContext } from '../hooks/useAppContext';
import { useAuth } from '../hooks/useAuth';

function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function MainLayout() {
  const { appName } = useAppContext();
  const {
    user,
    workspaces,
    activeWorkspace,
    isAuthenticated,
    logout,
    selectWorkspace,
  } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="header-left">
            <Link to="/" className="brand-link">
              <span className="brand-mark" aria-hidden="true">
                LF
              </span>
              <span>{appName}</span>
            </Link>
            <nav className="header-nav" aria-label="Main navigation">
              {isAuthenticated && (
                <>
                  <NavLink
                    to="/"
                    end
                    className={({ isActive }) =>
                      isActive ? 'nav-link nav-link-active' : 'nav-link'
                    }
                  >
                    Shortener
                  </NavLink>
                  <NavLink
                    to="/campaigns"
                    className={({ isActive }) =>
                      isActive ? 'nav-link nav-link-active' : 'nav-link'
                    }
                  >
                    Campaigns
                  </NavLink>
                  <NavLink
                    to="/analytics"
                    className={({ isActive }) =>
                      isActive ? 'nav-link nav-link-active' : 'nav-link'
                    }
                  >
                    Analytics
                  </NavLink>
                  <NavLink
                    to="/team"
                    className={({ isActive }) =>
                      isActive ? 'nav-link nav-link-active' : 'nav-link'
                    }
                  >
                    Team
                  </NavLink>
                </>
              )}
              <NavLink
                to="/status"
                className={({ isActive }) =>
                  isActive ? 'nav-link nav-link-active' : 'nav-link'
                }
              >
                Status
              </NavLink>
            </nav>
          </div>

          <div className="header-right">
            {isAuthenticated && user ? (
              <div className="user-session-bar">
                {workspaces.length > 1 ? (
                  <select
                    aria-label="Active workspace"
                    className="workspace-select"
                    value={activeWorkspace?.id ?? ''}
                    onChange={(event) => selectWorkspace(Number(event.target.value))}
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name} ({ws.role})
                      </option>
                    ))}
                  </select>
                ) : (
                  activeWorkspace && (
                    <span className="workspace-badge">
                      {activeWorkspace.name} · {activeWorkspace.role}
                    </span>
                  )
                )}

                <span className="user-chip" title={user.email}>
                  <span className="user-chip-avatar" aria-hidden="true">
                    {getUserInitials(user.fullName)}
                  </span>
                  <span className="user-label">{user.fullName}</span>
                </span>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    void handleLogout();
                  }}
                >
                  Logout
                </button>
              </div>
            ) : (
              <nav className="header-nav" aria-label="Authentication navigation">
                <NavLink
                  to="/login"
                  className={({ isActive }) =>
                    isActive ? 'nav-link nav-link-active' : 'nav-link'
                  }
                >
                  Login
                </NavLink>
                <NavLink
                  to="/register"
                  className={({ isActive }) =>
                    isActive ? 'nav-link nav-link-active' : 'nav-link'
                  }
                >
                  Register
                </NavLink>
              </nav>
            )}
          </div>
        </div>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
