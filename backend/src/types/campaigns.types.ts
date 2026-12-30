export interface CampaignDto {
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
  botClickCount: number;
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
  items: CampaignDto[];
  pagination: CampaignPaginationMeta;
}

export interface CreateCampaignInput {
  name: string;
  description?: string | null | undefined;
  utmSource?: string | null | undefined;
  utmMedium?: string | null | undefined;
  utmCampaign?: string | null | undefined;
  startsAt?: string | null | undefined;
  endsAt?: string | null | undefined;
}

export interface UpdateCampaignInput {
  name?: string | undefined;
  description?: string | null | undefined;
  utmSource?: string | null | undefined;
  utmMedium?: string | null | undefined;
  utmCampaign?: string | null | undefined;
  startsAt?: string | null | undefined;
  endsAt?: string | null | undefined;
}

export interface ListCampaignsQuery {
  page: number;
  limit: number;
}
