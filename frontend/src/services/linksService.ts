import type { ApiSuccessResponse } from '../types/api.types';
import type {
  CreateLinkPayload,
  LinkItem,
  PaginatedLinksData,
  UpdateLinkPayload,
} from '../types/links.types';
import { apiClient } from './apiClient';

export async function createShortLink(payload: CreateLinkPayload): Promise<LinkItem> {
  const response = await apiClient.post<ApiSuccessResponse<LinkItem>>('/links', payload);
  return response.data.data;
}

export async function fetchLinks(
  page = 1,
  limit = 10,
  campaignId?: number
): Promise<PaginatedLinksData> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedLinksData>>('/links', {
    params: {
      page,
      limit,
      ...(campaignId !== undefined ? { campaignId } : {}),
    },
  });
  return response.data.data;
}

export async function fetchLinkById(id: number): Promise<LinkItem> {
  const response = await apiClient.get<ApiSuccessResponse<LinkItem>>(`/links/${id}`);
  return response.data.data;
}

export async function updateShortLink(
  id: number,
  payload: UpdateLinkPayload
): Promise<LinkItem> {
  const response = await apiClient.put<ApiSuccessResponse<LinkItem>>(
    `/links/${id}`,
    payload
  );
  return response.data.data;
}

export async function deleteShortLink(
  id: number
): Promise<{ id: number; deleted: true }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ id: number; deleted: true }>
  >(`/links/${id}`);
  return response.data.data;
}
