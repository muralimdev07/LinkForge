import { useCallback, useEffect, useState } from 'react';
import {
  fetchAnalyticsOverview,
  fetchAnalyticsTrends,
  fetchCampaignPerformance,
  fetchTopPerformingLinks,
} from '../services/analyticsService';
import type {
  AnalyticsOverviewData,
  AnalyticsPreset,
  CampaignPerformanceItem,
  ClickTrendsData,
  TopLinkItem,
  TrendGranularity,
} from '../types/analytics.types';
import { useAuth } from './useAuth';

interface UseAnalyticsResult {
  preset: AnalyticsPreset;
  customFrom: string;
  customTo: string;
  isCustomRange: boolean;
  granularity: TrendGranularity;
  overview: AnalyticsOverviewData | null;
  trends: ClickTrendsData | null;
  topLinks: TopLinkItem[];
  campaignPerformance: CampaignPerformanceItem[];
  isLoading: boolean;
  error: string | null;
  setPresetRange: (nextPreset: AnalyticsPreset) => void;
  applyCustomRange: (from: string, to: string) => void;
  setGranularity: (nextGranularity: TrendGranularity) => void;
  refresh: () => void;
}

export function useAnalytics(): UseAnalyticsResult {
  const { activeWorkspace } = useAuth();
  const activeWorkspaceId = activeWorkspace?.id ?? null;

  const [preset, setPreset] = useState<AnalyticsPreset>('30d');
  const [customFrom, setCustomFrom] = useState<string>('');
  const [customTo, setCustomTo] = useState<string>('');
  const [isCustomRange, setIsCustomRange] = useState<boolean>(false);
  const [granularity, setGranularityState] = useState<TrendGranularity>('daily');

  const [overview, setOverview] = useState<AnalyticsOverviewData | null>(null);
  const [trends, setTrends] = useState<ClickTrendsData | null>(null);
  const [topLinks, setTopLinks] = useState<TopLinkItem[]>([]);
  const [campaignPerformance, setCampaignPerformance] = useState<
    CampaignPerformanceItem[]
  >([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    if (activeWorkspaceId === null) {
      return;
    }

    let isMounted = true;
    const baseFilters = isCustomRange
      ? {
          preset,
          ...(customFrom ? { from: customFrom } : {}),
          ...(customTo ? { to: customTo } : {}),
        }
      : { preset };

    Promise.all([
      fetchAnalyticsOverview(baseFilters),
      fetchAnalyticsTrends({ ...baseFilters, granularity }),
      fetchTopPerformingLinks({ ...baseFilters, limit: 10 }),
      fetchCampaignPerformance({ ...baseFilters, limit: 20 }),
    ])
      .then(([overviewData, trendsData, topLinksData, campaignData]) => {
        if (!isMounted) return;
        setOverview(overviewData);
        setTrends(trendsData);
        setTopLinks(topLinksData);
        setCampaignPerformance(campaignData);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const message =
          err instanceof Error ? err.message : 'Failed to load workspace analytics';
        setError(message);
      })
      .finally(() => {
        if (!isMounted) return;
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [
    activeWorkspaceId,
    preset,
    customFrom,
    customTo,
    isCustomRange,
    granularity,
    reloadTick,
  ]);

  const setPresetRange = useCallback((nextPreset: AnalyticsPreset) => {
    setIsLoading(true);
    setIsCustomRange(false);
    setPreset(nextPreset);
  }, []);

  const applyCustomRange = useCallback((from: string, to: string) => {
    setIsLoading(true);
    setCustomFrom(from);
    setCustomTo(to);
    setIsCustomRange(true);
  }, []);

  const setGranularity = useCallback((nextGranularity: TrendGranularity) => {
    setIsLoading(true);
    setGranularityState(nextGranularity);
  }, []);

  const refresh = useCallback(() => {
    setIsLoading(true);
    setReloadTick((prev) => prev + 1);
  }, []);

  return {
    preset,
    customFrom,
    customTo,
    isCustomRange,
    granularity,
    overview,
    trends,
    topLinks,
    campaignPerformance,
    isLoading,
    error,
    setPresetRange,
    applyCustomRange,
    setGranularity,
    refresh,
  };
}
