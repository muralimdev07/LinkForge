export type AnalyticsPreset = '7d' | '30d' | '90d' | 'all';
export type TrendGranularity = 'daily' | 'weekly' | 'monthly';

export interface AnalyticsDateRange {
  preset: AnalyticsPreset | 'custom';
  from: string;
  to: string;
}

export interface AnalyticsOverviewData {
  totalLinks: number;
  activeLinks: number;
  totalClicks: number;
  clicksInRange: number;
  botClicksInRange: number;
  totalCampaigns: number;
  range: AnalyticsDateRange;
}

export interface ClickTrendPoint {
  period: string;
  clicks: number;
  botClicks: number;
}

export interface ClickTrendsData {
  granularity: TrendGranularity;
  range: AnalyticsDateRange;
  series: ClickTrendPoint[];
  weeklySummary: ClickTrendPoint[];
  monthlySummary: ClickTrendPoint[];
}

export interface TopLinkItem {
  id: number;
  shortCode: string;
  shortUrl: string;
  originalUrl: string;
  title: string | null;
  isActive: boolean;
  totalClicks: number;
  botClicks: number;
}

export interface CampaignPerformanceItem {
  id: number;
  name: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  linkCount: number;
  totalClicks: number;
  botClicks: number;
}

export interface AnalyticsFilterParams {
  preset: AnalyticsPreset;
  from?: string;
  to?: string;
  granularity?: TrendGranularity;
  limit?: number;
}
