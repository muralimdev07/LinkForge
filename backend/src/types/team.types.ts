import type { WorkspaceSummaryDto } from './auth.types.js';
import type { EmailDeliveryStatus, WorkspaceRole } from './database.types.js';

export type EffectiveInvitationStatus =
  | 'pending'
  | 'accepted'
  | 'revoked'
  | 'expired';

export interface TeamMemberDto {
  userId: number;
  email: string;
  fullName: string;
  role: WorkspaceRole;
  isActive: boolean;
  joinedAt: string;
}

export interface EmailDeliverySummary {
  status: EmailDeliveryStatus;
  configured: boolean;
  sent: boolean;
  provider: 'resend' | null;
  providerMessageId: string | null;
  attemptedAt: string | null;
  sentAt: string | null;
  errorMessage: string | null;
}

export interface InvitationDto {
  id: number;
  workspaceId: number;
  email: string;
  role: WorkspaceRole;
  status: EffectiveInvitationStatus;
  emailStatus: EmailDeliveryStatus;
  emailError: string | null;
  emailSentAt: string | null;
  emailLastAttemptAt: string | null;
  invitedByName: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
}

export interface CreatedInvitationData {
  invitation: InvitationDto;
  invitePath: string;
  inviteUrl: string;
  emailDelivery: EmailDeliverySummary;
}

export interface ResendInvitationEmailData {
  invitation: InvitationDto;
  emailDelivery: EmailDeliverySummary;
}

export interface InvitationPreviewData {
  valid: boolean;
  status: EffectiveInvitationStatus;
  workspaceName: string;
  role: WorkspaceRole;
  expiresAt: string;
}

export interface AcceptedInvitationData {
  workspace: WorkspaceSummaryDto;
  membershipCreated: true;
}

export interface CreateInvitationInput {
  email: string;
  role: WorkspaceRole;
}

export interface UpdateMemberRoleInput {
  role: WorkspaceRole;
}
