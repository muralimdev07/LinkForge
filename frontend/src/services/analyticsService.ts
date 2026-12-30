import type { ApiSuccessResponse } from '../types/api.types';
import type {
  AnalyticsFilterParams,
  AnalyticsOverviewData,
  CampaignPerformanceItem,
  ClickTrendsData,
  TopLinkItem,
} from '../types/analytics.types';
import { apiClient } from './apiClient';

function buildQueryParams(filters: AnalyticsFilterParams): Record<string, string | number> {
  const params: Record<string, string | number> = {
    preset: filters.preset,
  };
  if (filters.from) {
    params.from = filters.from;
  }
  if (filters.to) {
    params.to = filters.to;
  }
  if (filters.granularity) {
    params.granularity = filters.granularity;
  }
  if (filters.limit !== undefined) {
    params.limit = filters.limit;
  }
  return params;
}

export async function fetchAnalyticsOverview(
  filters: AnalyticsFilterParams
): Promise<AnalyticsOverviewData> {
  const response = await apiClient.get<ApiSuccessResponse<AnalyticsOverviewData>>(
    '/analytics/overview',
    { params: buildQueryParams(filters) }
  );
  return response.data.data;
}

export async function fetchAnalyticsTrends(
  filters: AnalyticsFilterParams
): Promise<ClickTrendsData> {
  const response = await apiClient.get<ApiSuccessResponse<ClickTrendsData>>(
    '/analytics/trends',
    { params: buildQueryParams(filters) }
  );
  return response.data.data;
}

export async function fetchTopPerformingLinks(
  filters: AnalyticsFilterParams
): Promise<TopLinkItem[]> {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: TopLinkItem[] }>
  >('/analytics/top-links', { params: buildQueryParams(filters) });
  return response.data.data.items;
}

export async function fetchCampaignPerformance(
  filters: AnalyticsFilterParams
): Promise<CampaignPerformanceItem[]> {
  const response = await apiClient.get<
    ApiSuccessResponse<{ items: CampaignPerformanceItem[] }>
  >('/analytics/campaigns', { params: buildQueryParams(filters) });
  return response.data.data.items;
}
