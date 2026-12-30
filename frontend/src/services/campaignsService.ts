import type { ApiSuccessResponse } from '../types/api.types';
import type {
  CampaignItem,
  CreateCampaignPayload,
  PaginatedCampaignsData,
  UpdateCampaignPayload,
} from '../types/campaigns.types';
import { apiClient } from './apiClient';

export async function fetchCampaigns(
  page = 1,
  limit = 10
): Promise<PaginatedCampaignsData> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedCampaignsData>>(
    '/campaigns',
    { params: { page, limit } }
  );
  return response.data.data;
}

export async function fetchCampaignById(id: number): Promise<CampaignItem> {
  const response = await apiClient.get<ApiSuccessResponse<CampaignItem>>(
    `/campaigns/${id}`
  );
  return response.data.data;
}

export async function createCampaign(
  payload: CreateCampaignPayload
): Promise<CampaignItem> {
  const response = await apiClient.post<ApiSuccessResponse<CampaignItem>>(
    '/campaigns',
    payload
  );
  return response.data.data;
}

export async function updateCampaign(
  id: number,
  payload: UpdateCampaignPayload
): Promise<CampaignItem> {
  const response = await apiClient.put<ApiSuccessResponse<CampaignItem>>(
    `/campaigns/${id}`,
    payload
  );
  return response.data.data;
}

export async function deleteCampaign(
  id: number
): Promise<{ id: number; deleted: true }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ id: number; deleted: true }>
  >(`/campaigns/${id}`);
  return response.data.data;
}
