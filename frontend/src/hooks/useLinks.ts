import { useCallback, useEffect, useState } from 'react';
import {
  createShortLink,
  deleteShortLink,
  fetchLinks,
  updateShortLink,
} from '../services/linksService';
import type {
  CreateLinkPayload,
  LinkItem,
  PaginationMeta,
  UpdateLinkPayload,
} from '../types/links.types';
import { useAuth } from './useAuth';

const DEFAULT_LIMIT = 10;

interface UseLinksOptions {
  fixedCampaignId?: number;
}

interface WorkspaceLinksViewState {
  forWorkspaceId: number | null;
  page: number;
  campaignFilter: number | null;
}

interface UseLinksResult {
  links: LinkItem[];
  pagination: PaginationMeta;
  campaignFilter: number | null;
  setCampaignFilter: (campaignId: number | null) => void;
  isLoading: boolean;
  isSubmitting: boolean;
  error: string | null;
  lastCreatedLink: LinkItem | null;
  createLink: (payload: CreateLinkPayload) => Promise<LinkItem | null>;
  updateLink: (id: number, payload: UpdateLinkPayload) => Promise<LinkItem>;
  removeLink: (id: number) => Promise<boolean>;
  goToPage: (page: number) => void;
  refresh: () => Promise<void>;
}

export function useLinks(options?: UseLinksOptions): UseLinksResult {
  const { activeWorkspace } = useAuth();
  const activeWorkspaceId = activeWorkspace?.id ?? null;
  const fixedCampaignId = options?.fixedCampaignId;

  const [links, setLinks] = useState<LinkItem[]>([]);
  const [viewState, setViewState] = useState<WorkspaceLinksViewState>({
    forWorkspaceId: activeWorkspaceId,
    page: 1,
    campaignFilter: null,
  });
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: DEFAULT_LIMIT,
    totalItems: 0,
    totalPages: 0,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCreatedLink, setLastCreatedLink] = useState<LinkItem | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const page =
    viewState.forWorkspaceId === activeWorkspaceId ? viewState.page : 1;
  const campaignFilter =
    viewState.forWorkspaceId === activeWorkspaceId
      ? viewState.campaignFilter
      : null;

  const effectiveCampaignId =
    fixedCampaignId !== undefined ? fixedCampaignId : campaignFilter ?? undefined;

  const visibleLastCreatedLink =
    lastCreatedLink && lastCreatedLink.workspaceId === activeWorkspaceId
      ? lastCreatedLink
      : null;

  useEffect(() => {
    if (activeWorkspaceId === null) {
      return;
    }

    let isMounted = true;

    fetchLinks(page, DEFAULT_LIMIT, effectiveCampaignId)
      .then((data) => {
        if (!isMounted) return;
        setLinks(data.items);
        setPagination(data.pagination);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const message =
          err instanceof Error ? err.message : 'Failed to load links';
        setError(message);
      })
      .finally(() => {
        if (!isMounted) return;
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeWorkspaceId, page, effectiveCampaignId, reloadTick]);

  const setCampaignFilter = useCallback(
    (nextCampaignId: number | null) => {
      setIsLoading(true);
      setViewState({
        forWorkspaceId: activeWorkspaceId,
        page: 1,
        campaignFilter: nextCampaignId,
      });
    },
    [activeWorkspaceId]
  );

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchLinks(page, DEFAULT_LIMIT, effectiveCampaignId);
      setLinks(data.items);
      setPagination(data.pagination);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load links';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [page, effectiveCampaignId]);

  const createLink = useCallback(
    async (payload: CreateLinkPayload): Promise<LinkItem | null> => {
      setIsSubmitting(true);
      setError(null);
      try {
        const created = await createShortLink(payload);
        setLastCreatedLink(created);
        if (page !== 1) {
          setViewState((prev) => ({
            forWorkspaceId: activeWorkspaceId,
            page: 1,
            campaignFilter:
              prev.forWorkspaceId === activeWorkspaceId
                ? prev.campaignFilter
                : null,
          }));
        } else {
          setReloadTick((prev) => prev + 1);
        }
        return created;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to create short link';
        setError(message);
        return null;
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeWorkspaceId, page]
  );

  const updateLink = useCallback(
    async (id: number, payload: UpdateLinkPayload): Promise<LinkItem> => {
      const updated = await updateShortLink(id, payload);
      setLastCreatedLink((prev) => (prev?.id === id ? updated : prev));
      setReloadTick((prev) => prev + 1);
      return updated;
    },
    []
  );

  const removeLink = useCallback(async (id: number): Promise<boolean> => {
    setError(null);
    try {
      await deleteShortLink(id);
      setLastCreatedLink((prev) => (prev?.id === id ? null : prev));
      setReloadTick((prev) => prev + 1);
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to delete link';
      setError(message);
      return false;
    }
  }, []);

  const goToPage = useCallback(
    (nextPage: number) => {
      setIsLoading(true);
      setViewState((prev) => ({
        forWorkspaceId: activeWorkspaceId,
        page: nextPage,
        campaignFilter:
          prev.forWorkspaceId === activeWorkspaceId ? prev.campaignFilter : null,
      }));
    },
    [activeWorkspaceId]
  );

  return {
    links,
    pagination,
    campaignFilter,
    setCampaignFilter,
    isLoading,
    isSubmitting,
    error,
    lastCreatedLink: visibleLastCreatedLink,
    createLink,
    updateLink,
    removeLink,
    goToPage,
    refresh,
  };
}
