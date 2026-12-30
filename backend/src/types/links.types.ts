export interface LinkDto {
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
  botClickCount: number;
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
  items: LinkDto[];
  pagination: PaginationMeta;
}

export interface CreateLinkInput {
  originalUrl: string;
  title?: string | null | undefined;
  expiresAt?: string | null | undefined;
  campaignId?: number | null | undefined;
}

export interface UpdateLinkInput {
  originalUrl?: string | undefined;
  title?: string | null | undefined;
  campaignId?: number | null | undefined;
}

export interface ListLinksQuery {
  page: number;
  limit: number;
  campaignId?: number | undefined;
}

export interface ClickMetadata {
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
  referrer?: string | undefined;
}
