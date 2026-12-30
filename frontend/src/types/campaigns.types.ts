export interface CampaignItem {
  id: number;
  workspaceId: number;
  createdBy: number;
  name: string;
  description: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  startsAt: string | null;
  endsAt: string | null;
  linkCount: number;
  clickCount: number;
  botClickCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignPaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedCampaignsData {
  items: CampaignItem[];
  pagination: CampaignPaginationMeta;
}

export interface CreateCampaignPayload {
  name: string;
  description?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
}

export interface UpdateCampaignPayload {
  name?: string;
  description?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
}
