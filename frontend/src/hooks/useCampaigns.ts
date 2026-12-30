import { useCallback, useEffect, useState } from 'react';
import {
  createCampaign,
  deleteCampaign,
  fetchCampaigns,
  updateCampaign,
} from '../services/campaignsService';
import type {
  CampaignItem,
  CampaignPaginationMeta,
  CreateCampaignPayload,
  UpdateCampaignPayload,
} from '../types/campaigns.types';
import { useAuth } from './useAuth';

interface WorkspaceCampaignsViewState {
  forWorkspaceId: number | null;
  page: number;
}

interface UseCampaignsResult {
  campaigns: CampaignItem[];
  pagination: CampaignPaginationMeta;
  isLoading: boolean;
  error: string | null;
  createCampaignItem: (payload: CreateCampaignPayload) => Promise<CampaignItem>;
  updateCampaignItem: (
    id: number,
    payload: UpdateCampaignPayload
  ) => Promise<CampaignItem>;
  removeCampaign: (id: number) => Promise<boolean>;
  goToPage: (page: number) => void;
  refresh: () => Promise<void>;
}

export function useCampaigns(limit = 10): UseCampaignsResult {
  const { activeWorkspace } = useAuth();
  const activeWorkspaceId = activeWorkspace?.id ?? null;

  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [viewState, setViewState] = useState<WorkspaceCampaignsViewState>({
    forWorkspaceId: activeWorkspaceId,
    page: 1,
  });
  const [pagination, setPagination] = useState<CampaignPaginationMeta>({
    page: 1,
    limit,
    totalItems: 0,
    totalPages: 0,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const page =
    viewState.forWorkspaceId === activeWorkspaceId ? viewState.page : 1;

  useEffect(() => {
    if (activeWorkspaceId === null) {
      return;
    }

    let isMounted = true;

    fetchCampaigns(page, limit)
      .then((data) => {
        if (!isMounted) return;
        setCampaigns(data.items);
        setPagination(data.pagination);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const message =
          err instanceof Error ? err.message : 'Failed to load campaigns';
        setError(message);
      })
      .finally(() => {
        if (!isMounted) return;
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeWorkspaceId, page, limit, reloadTick]);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchCampaigns(page, limit);
      setCampaigns(data.items);
      setPagination(data.pagination);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load campaigns';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit]);

  const createCampaignItem = useCallback(
    async (payload: CreateCampaignPayload): Promise<CampaignItem> => {
      const created = await createCampaign(payload);
      if (page !== 1) {
        setViewState({ forWorkspaceId: activeWorkspaceId, page: 1 });
      } else {
        setReloadTick((prev) => prev + 1);
      }
      return created;
    },
    [activeWorkspaceId, page]
  );

  const updateCampaignItem = useCallback(
    async (id: number, payload: UpdateCampaignPayload): Promise<CampaignItem> => {
      const updated = await updateCampaign(id, payload);
      setReloadTick((prev) => prev + 1);
      return updated;
    },
    []
  );

  const removeCampaign = useCallback(async (id: number): Promise<boolean> => {
    setError(null);
    try {
      await deleteCampaign(id);
      setReloadTick((prev) => prev + 1);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to delete campaign';
      setError(message);
      return false;
    }
  }, []);

  const goToPage = useCallback(
    (nextPage: number) => {
      setIsLoading(true);
      setViewState({ forWorkspaceId: activeWorkspaceId, page: nextPage });
    },
    [activeWorkspaceId]
  );

  return {
    campaigns,
    pagination,
    isLoading,
    error,
    createCampaignItem,
    updateCampaignItem,
    removeCampaign,
    goToPage,
    refresh,
  };
}
