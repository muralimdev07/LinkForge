export type AnalyticsPreset = '7d' | '30d' | '90d' | 'all';
export type TrendGranularity = 'daily' | 'weekly' | 'monthly';

export interface AnalyticsDateRange {
  preset: AnalyticsPreset | 'custom';
  from: string;
  to: string;
}

export interface AnalyticsOverviewDto {
  totalLinks: number;
  activeLinks: number;
  totalClicks: number;
  clicksInRange: number;
  botClicksInRange: number;
  totalCampaigns: number;
  range: AnalyticsDateRange;
}

export interface ClickTrendPointDto {
  period: string;
  clicks: number;
  botClicks: number;
}

export interface ClickTrendsDto {
  granularity: TrendGranularity;
  range: AnalyticsDateRange;
  series: ClickTrendPointDto[];
  weeklySummary: ClickTrendPointDto[];
  monthlySummary: ClickTrendPointDto[];
}

export interface TopLinkDto {
  id: number;
  shortCode: string;
  shortUrl: string;
  originalUrl: string;
  title: string | null;
  isActive: boolean;
  totalClicks: number;
  botClicks: number;
}

export interface CampaignPerformanceDto {
  id: number;
  name: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  linkCount: number;
  totalClicks: number;
  botClicks: number;
}

export interface AnalyticsQueryInput {
  preset: AnalyticsPreset;
  from?: string | undefined;
  to?: string | undefined;
}

export interface AnalyticsTrendsQueryInput extends AnalyticsQueryInput {
  granularity: TrendGranularity;
}

export interface AnalyticsListQueryInput extends AnalyticsQueryInput {
  limit: number;
}
