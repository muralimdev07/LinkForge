import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  setApiUnauthorizedHandler,
  setApiWorkspaceId,
} from '../services/apiClient';
import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
} from '../services/authService';
import type {
  AuthSessionData,
  AuthUser,
  LoginPayload,
  RegisterPayload,
  WorkspaceSummary,
} from '../types/auth.types';
import { AuthContext } from './authContextValue';

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceSummary | null>(null);
  const [isHydrating, setIsHydrating] = useState<boolean>(true);

  const applySession = useCallback(
    (session: AuthSessionData, preferredWorkspaceId?: number) => {
      setUser(session.user);
      setWorkspaces(session.workspaces);
      const selected =
        (preferredWorkspaceId !== undefined
          ? session.workspaces.find((w) => w.id === preferredWorkspaceId)
          : undefined) ??
        session.workspaces[0] ??
        null;
      setActiveWorkspace(selected);
      setApiWorkspaceId(selected?.id ?? null);
    },
    []
  );

  const clearSession = useCallback(() => {
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspace(null);
    setApiWorkspaceId(null);
  }, []);

  useEffect(() => {
    setApiUnauthorizedHandler(clearSession);
    return () => {
      setApiUnauthorizedHandler(null);
    };
  }, [clearSession]);

  useEffect(() => {
    let isMounted = true;

    fetchCurrentUser()
      .then((session) => {
        if (!isMounted) return;
        applySession(session);
      })
      .catch(() => {
        if (!isMounted) return;
        clearSession();
      })
      .finally(() => {
        if (!isMounted) return;
        setIsHydrating(false);
      });

    return () => {
      isMounted = false;
    };
  }, [applySession, clearSession]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const session = await loginUser(payload);
      applySession(session);
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const session = await registerUser(payload);
      applySession(session);
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const selectWorkspace = useCallback(
    (workspaceId: number) => {
      const found = workspaces.find((w) => w.id === workspaceId) ?? null;
      setActiveWorkspace(found);
      setApiWorkspaceId(found?.id ?? null);
    },
    [workspaces]
  );

  const refreshSession = useCallback(
    async (preferredWorkspaceId?: number) => {
      const session = await fetchCurrentUser();
      const targetId = preferredWorkspaceId ?? activeWorkspace?.id;
      applySession(session, targetId);
    },
    [activeWorkspace?.id, applySession]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        activeWorkspace,
        isHydrating,
        isAuthenticated: user !== null,
        login,
        register,
        logout,
        selectWorkspace,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
