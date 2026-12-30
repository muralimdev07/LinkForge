import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CampaignItem } from '../types/campaigns.types';
import type { LinkItem, PaginationMeta } from '../types/links.types';

interface LinksListProps {
  links: LinkItem[];
  pagination: PaginationMeta;
  campaigns?: CampaignItem[];
  campaignFilter?: number | null;
  onCampaignFilterChange?: (campaignId: number | null) => void;
  isLoading: boolean;
  canWrite?: boolean;
  onEdit: (link: LinkItem) => void;
  onDetach?: ((id: number) => Promise<void>) | undefined;
  onDelete: (id: number) => Promise<boolean>;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
}

export function LinksList({
  links,
  pagination,
  campaigns = [],
  campaignFilter = null,
  onCampaignFilterChange,
  isLoading,
  canWrite = true,
  onEdit,
  onDetach,
  onDelete,
  onPageChange,
  onRefresh,
}: LinksListProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [detachingId, setDetachingId] = useState<number | null>(null);

  const campaignNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of campaigns) {
      map.set(c.id, c.name);
    }
    return map;
  }, [campaigns]);

  async function handleCopy(link: LinkItem) {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      setCopiedId(link.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === link.id ? null : current));
      }, 2000);
    } catch {
      setCopiedId(null);
    }
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleDetach(id: number) {
    if (!onDetach) return;
    setDetachingId(id);
    try {
      await onDetach(id);
    } finally {
      setDetachingId(null);
    }
  }

  return (
    <section className="links-section" aria-label="Created short links">
      <div className="links-section-header">
        <div>
          <h2>Created Links</h2>
          <p className="section-caption">
            {pagination.totalItems} {pagination.totalItems === 1 ? 'link' : 'links'} total
          </p>
        </div>
        <div className="links-controls">
          {onCampaignFilterChange && (
            <select
              aria-label="Filter links by campaign"
              className="filter-select"
              value={campaignFilter !== null ? String(campaignFilter) : ''}
              onChange={(event) => {
                const raw = event.target.value;
                onCampaignFilterChange(raw === '' ? null : Number(raw));
              }}
              disabled={isLoading}
            >
              <option value="">All campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="secondary-button"
            onClick={onRefresh}
            disabled={isLoading}
          >
            {isLoading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      {isLoading && links.length === 0 ? (
        <div className="empty-state">Loading links...</div>
      ) : links.length === 0 ? (
        <div className="empty-state">
          {campaignFilter !== null
            ? 'No links found for the selected campaign.'
            : 'No short links created yet. Enter a URL above to create your first link.'}
        </div>
      ) : (
        <div className="links-list">
          {links.map((link) => {
            const campaignName =
              link.campaignId !== null
                ? campaignNameById.get(link.campaignId) ?? `Campaign #${link.campaignId}`
                : null;

            return (
              <article key={link.id} className="link-item-card">
                <div className="link-item-main">
                  <div className="link-item-top">
                    <strong className="link-item-title">
                      {link.title || link.shortCode}
                    </strong>
                    <span className="click-pill">
                      {link.clickCount} {link.clickCount === 1 ? 'click' : 'clicks'}
                    </span>
                    {link.campaignId !== null && campaignName && (
                      <Link
                        to={`/campaigns/${link.campaignId}`}
                        className="campaign-badge-link"
                      >
                        {campaignName}
                      </Link>
                    )}
                  </div>

                  <a
                    href={link.shortUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="short-url-link"
                  >
                    {link.shortUrl}
                  </a>

                  <p className="link-original-url" title={link.originalUrl}>
                    {link.originalUrl}
                  </p>

                  <p className="link-meta">
                    Created {new Date(link.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="link-item-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void handleCopy(link);
                    }}
                  >
                    {copiedId === link.id ? 'Copied!' : 'Copy'}
                  </button>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => onEdit(link)}
                      >
                        Edit
                      </button>
                      {onDetach && link.campaignId !== null && (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={detachingId === link.id}
                          onClick={() => {
                            void handleDetach(link.id);
                          }}
                        >
                          {detachingId === link.id ? 'Detaching...' : 'Detach'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="danger-button"
                        disabled={deletingId === link.id}
                        onClick={() => {
                          void handleDelete(link.id);
                        }}
                      >
                        {deletingId === link.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="pagination-bar">
          <button
            type="button"
            className="secondary-button"
            disabled={pagination.page <= 1 || isLoading}
            onClick={() => onPageChange(pagination.page - 1)}
          >
            Previous
          </button>
          <span className="pagination-info">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            className="secondary-button"
            disabled={pagination.page >= pagination.totalPages || isLoading}
            onClick={() => onPageChange(pagination.page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
