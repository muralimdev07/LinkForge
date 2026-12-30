import type { ApiSuccessResponse } from '../types/api.types';
import type { WorkspaceRole } from '../types/auth.types';
import type {
  AcceptedInvitationData,
  CreatedInvitationData,
  CreateInvitationPayload,
  InvitationItem,
  InvitationPreviewData,
  ResendInvitationEmailData,
  TeamMemberItem,
} from '../types/team.types';
import { apiClient } from './apiClient';

export async function fetchTeamMembers(): Promise<TeamMemberItem[]> {
  const response = await apiClient.get<ApiSuccessResponse<TeamMemberItem[]>>(
    '/team/members'
  );
  return response.data.data;
}

export async function fetchTeamInvitations(): Promise<InvitationItem[]> {
  const response = await apiClient.get<ApiSuccessResponse<InvitationItem[]>>(
    '/team/invitations'
  );
  return response.data.data;
}

export async function createTeamInvitation(
  payload: CreateInvitationPayload
): Promise<CreatedInvitationData> {
  const response = await apiClient.post<ApiSuccessResponse<CreatedInvitationData>>(
    '/team/invitations',
    payload
  );
  return response.data.data;
}

export async function revokeTeamInvitation(
  id: number
): Promise<{ id: number; revoked: true }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ id: number; revoked: true }>
  >(`/team/invitations/${id}`);
  return response.data.data;
}

export async function resendTeamInvitationEmail(
  id: number
): Promise<ResendInvitationEmailData> {
  const response = await apiClient.post<
    ApiSuccessResponse<ResendInvitationEmailData>
  >(`/team/invitations/${id}/resend`);
  return response.data.data;
}

export async function updateTeamMemberRole(
  userId: number,
  role: WorkspaceRole
): Promise<TeamMemberItem> {
  const response = await apiClient.patch<ApiSuccessResponse<TeamMemberItem>>(
    `/team/members/${userId}/role`,
    { role }
  );
  return response.data.data;
}

export async function removeTeamMember(
  userId: number
): Promise<{ userId: number; removed: true }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ userId: number; removed: true }>
  >(`/team/members/${userId}`);
  return response.data.data;
}

export async function previewInvitation(
  token: string
): Promise<InvitationPreviewData> {
  const response = await apiClient.get<ApiSuccessResponse<InvitationPreviewData>>(
    '/invitations/preview',
    { params: { token } }
  );
  return response.data.data;
}

export async function acceptInvitation(
  token: string
): Promise<AcceptedInvitationData> {
  const response = await apiClient.post<ApiSuccessResponse<AcceptedInvitationData>>(
    '/invitations/accept',
    { token }
  );
  return response.data.data;
}
