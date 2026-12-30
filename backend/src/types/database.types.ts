export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface UserRecord {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface WorkspaceRecord {
  id: number;
  name: string;
  slug: string;
  owner_id: number;
  created_at: Date;
  updated_at: Date;
}

export interface WorkspaceMemberRecord {
  id: number;
  workspace_id: number;
  user_id: number;
  role: WorkspaceRole;
  created_at: Date;
  updated_at: Date;
}

export interface CampaignRecord {
  id: number;
  workspace_id: number;
  created_by: number;
  name: string;
  description: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  starts_at: Date | null;
  ends_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface LinkRecord {
  id: number;
  workspace_id: number;
  campaign_id: number | null;
  created_by: number;
  short_code: string;
  original_url: string;
  title: string | null;
  is_active: boolean;
  expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ClickRecord {
  id: number;
  workspace_id: number;
  link_id: number;
  clicked_at: Date;
  ip_hash: string | null;
  user_agent: string | null;
  referrer: string | null;
  country_code: string | null;
  device_type: string | null;
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked';

export type EmailDeliveryStatus = 'not_sent' | 'sent' | 'failed';

export interface WorkspaceInvitationRecord {
  id: number;
  workspace_id: number;
  invited_by: number;
  accepted_by: number | null;
  email: string;
  role: WorkspaceRole;
  token_hash: string;
  status: InvitationStatus;
  email_status: EmailDeliveryStatus;
  email_provider_id: string | null;
  email_error: string | null;
  email_sent_at: Date | null;
  email_last_attempt_at: Date | null;
  expires_at: Date;
  accepted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}
