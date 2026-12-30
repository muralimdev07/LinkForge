export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  isActive: boolean;
  createdAt: string;
}

export interface WorkspaceSummary {
  id: number;
  name: string;
  slug: string;
  role: WorkspaceRole;
}

export interface AuthSessionData {
  user: AuthUser;
  workspaces: WorkspaceSummary[];
}

export interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  workspaceName?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}
