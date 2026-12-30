export interface LinkItem {
  id: number;
  workspaceId: number;
  campaignId: number | null;
  createdBy: number;
  shortCode: string;
  shortUrl: string;
  originalUrl: string;
  title: string | null;
  isActive: boolean;
  expiresAt: string | null;
  clickCount: number;
  botClickCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedLinksData {
  items: LinkItem[];
  pagination: PaginationMeta;
}

export interface CreateLinkPayload {
  originalUrl: string;
  title?: string;
  campaignId?: number | null;
}

export interface UpdateLinkPayload {
  originalUrl?: string;
  title?: string | null;
  campaignId?: number | null;
}
