import type { WorkspaceRole } from './database.types.js';

export interface AuthJwtPayload {
  userId: number;
  email: string;
}

export interface AuthUserDto {
  id: number;
  email: string;
  fullName: string;
  isActive: boolean;
  createdAt: string;
}

export interface WorkspaceSummaryDto {
  id: number;
  name: string;
  slug: string;
  role: WorkspaceRole;
}

export interface AuthSessionData {
  user: AuthUserDto;
  workspaces: WorkspaceSummaryDto[];
}

export interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  workspaceName?: string | undefined;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthenticatedUserContext {
  userId: number;
  email: string;
  fullName: string;
}

export interface TenantContext {
  userId: number;
  workspaceId: number;
  role: WorkspaceRole;
}
