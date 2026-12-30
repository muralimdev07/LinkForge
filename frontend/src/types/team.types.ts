import type { WorkspaceRole, WorkspaceSummary } from './auth.types';

export type EffectiveInvitationStatus =
  | 'pending'
  | 'accepted'
  | 'revoked'
  | 'expired';

export type EmailDeliveryStatus = 'not_sent' | 'sent' | 'failed';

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

export interface TeamMemberItem {
  userId: number;
  email: string;
  fullName: string;
  role: WorkspaceRole;
  isActive: boolean;
  joinedAt: string;
}

export interface InvitationItem {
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
  invitation: InvitationItem;
  invitePath: string;
  inviteUrl: string;
  emailDelivery: EmailDeliverySummary;
}

export interface ResendInvitationEmailData {
  invitation: InvitationItem;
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
  workspace: WorkspaceSummary;
  membershipCreated: true;
}

export interface CreateInvitationPayload {
  email: string;
  role: WorkspaceRole;
}
