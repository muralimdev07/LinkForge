import { createContext } from 'react';
import type {
  AuthUser,
  LoginPayload,
  RegisterPayload,
  WorkspaceSummary,
} from '../types/auth.types';

export interface AuthContextValue {
  user: AuthUser | null;
  workspaces: WorkspaceSummary[];
  activeWorkspace: WorkspaceSummary | null;
  isHydrating: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  selectWorkspace: (workspaceId: number) => void;
  refreshSession: (preferredWorkspaceId?: number) => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
