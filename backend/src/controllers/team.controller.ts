import type { NextFunction, Request, Response } from 'express';
import type { ValidatedRequestData } from '../middleware/validate.js';
import {
  acceptInvitation,
  createWorkspaceInvitation,
  listWorkspaceInvitations,
  listWorkspaceMembers,
  previewInvitation,
  removeWorkspaceMember,
  resendWorkspaceInvitationEmail,
  revokeWorkspaceInvitation,
  updateMemberRole,
} from '../services/team.service.js';
import type { ApiSuccessResponse } from '../types/api.types.js';
import type {
  AuthenticatedUserContext,
  TenantContext,
} from '../types/auth.types.js';
import type {
  AcceptedInvitationData,
  CreatedInvitationData,
  CreateInvitationInput,
  InvitationDto,
  InvitationPreviewData,
  ResendInvitationEmailData,
  TeamMemberDto,
  UpdateMemberRoleInput,
} from '../types/team.types.js';
import { AppError } from '../utils/appError.js';

function getTenantContext(res: Response): TenantContext {
  const tenant = res.locals.tenant as TenantContext | undefined;
  if (!tenant) {
    throw new AppError('Workspace context missing', 403, 'WORKSPACE_ACCESS_DENIED');
  }
  return tenant;
}

function getAuthContext(res: Response): AuthenticatedUserContext {
  const auth = res.locals.auth as AuthenticatedUserContext | undefined;
  if (!auth) {
    throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
  }
  return auth;
}

export async function listMembersHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<TeamMemberDto[]>>,
  next: NextFunction
): Promise<void> {
  try {
    const { workspaceId } = getTenantContext(res);
    const members = await listWorkspaceMembers(workspaceId);
    res.status(200).json({ success: true, data: members });
  } catch (error) {
    next(error);
  }
}

export async function listInvitationsHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<InvitationDto[]>>,
  next: NextFunction
): Promise<void> {
  try {
    const { workspaceId } = getTenantContext(res);
    const invitations = await listWorkspaceInvitations(workspaceId);
    res.status(200).json({ success: true, data: invitations });
  } catch (error) {
    next(error);
  }
}

export async function createInvitationHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<CreatedInvitationData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<CreateInvitationInput>;
    const { workspaceId, userId, role } = getTenantContext(res);
    const data = await createWorkspaceInvitation(
      workspaceId,
      userId,
      role,
      validated.body
    );
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function revokeInvitationHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<{ id: number; revoked: true }>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      unknown,
      { id: number }
    >;
    const { workspaceId } = getTenantContext(res);
    const data = await revokeWorkspaceInvitation(workspaceId, validated.params.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function resendInvitationHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<ResendInvitationEmailData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      unknown,
      { id: number }
    >;
    const { workspaceId } = getTenantContext(res);
    const data = await resendWorkspaceInvitationEmail(
      workspaceId,
      validated.params.id
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function updateMemberRoleHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<TeamMemberDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      UpdateMemberRoleInput,
      unknown,
      { userId: number }
    >;
    const { workspaceId, role: actorRole } = getTenantContext(res);
    const updated = await updateMemberRole(
      workspaceId,
      actorRole,
      validated.params.userId,
      validated.body.role
    );
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function removeMemberHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<{ userId: number; removed: true }>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      unknown,
      { userId: number }
    >;
    const { workspaceId, role: actorRole } = getTenantContext(res);
    const data = await removeWorkspaceMember(
      workspaceId,
      actorRole,
      validated.params.userId
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function previewInvitationHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<InvitationPreviewData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      { token: string }
    >;
    const data = await previewInvitation(validated.query.token);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function acceptInvitationHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<AcceptedInvitationData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<{
      token: string;
    }>;
    const auth = getAuthContext(res);
    const data = await acceptInvitation(
      validated.body.token,
      auth.userId,
      auth.email
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
