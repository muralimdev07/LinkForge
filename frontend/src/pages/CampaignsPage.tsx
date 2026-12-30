import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CampaignFormModal } from '../components/CampaignFormModal';
import { useAuth } from '../hooks/useAuth';
import { useCampaigns } from '../hooks/useCampaigns';
import type { CampaignItem } from '../types/campaigns.types';

function formatDateRange(startsAt: string | null, endsAt: string | null): string {
  if (!startsAt && !endsAt) {
    return 'No schedule set';
  }
  const startText = startsAt ? new Date(startsAt).toLocaleDateString() : 'Anytime';
  const endText = endsAt ? new Date(endsAt).toLocaleDateString() : 'Ongoing';
  return `${startText} — ${endText}`;
}

export function CampaignsPage() {
  const { activeWorkspace } = useAuth();
  const canWrite = activeWorkspace?.role !== 'viewer';

  const {
    campaigns,
    pagination,
    isLoading,
    error,
    createCampaignItem,
    updateCampaignItem,
    removeCampaign,
    goToPage,
    refresh,
  } = useCampaigns(10);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignItem | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  function openCreateModal() {
    setEditingCampaign(null);
    setIsModalOpen(true);
  }

  function openEditModal(campaign: CampaignItem) {
    setEditingCampaign(campaign);
    setIsModalOpen(true);
  }

  function closeModal() {
    setIsModalOpen(false);
    setEditingCampaign(null);
  }

  async function handleDelete(id: number) {
    setDeletingId(id);
    try {
      await removeCampaign(id);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="campaigns-page">
      <div className="page-header-row">
        <div className="hero-block">
          <h1>Campaigns</h1>
          <p className="subtitle">
            Organize workspace short links into trackable marketing campaigns.
          </p>
        </div>

        {canWrite ? (
          <button
            type="button"
            className="primary-button"
            onClick={openCreateModal}
          >
            Create Campaign
          </button>
        ) : (
          <span className="readonly-pill">Read-only viewer</span>
        )}
      </div>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      <section className="links-section" aria-label="Workspace campaigns">
        <div className="links-section-header">
          <div>
            <h2>Workspace Campaigns</h2>
            <p className="section-caption">
              {pagination.totalItems}{' '}
              {pagination.totalItems === 1 ? 'campaign' : 'campaigns'} total
            </p>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              void refresh();
            }}
            disabled={isLoading}
          >
            {isLoading ? 'Loading...' : 'Refresh'}
          </button>
        </div>

        {isLoading && campaigns.length === 0 ? (
          <div className="empty-state">Loading campaigns...</div>
        ) : campaigns.length === 0 ? (
          <div className="empty-state">
            No campaigns in this workspace yet.
            {canWrite && ' Click "Create Campaign" to organize your links.'}
          </div>
        ) : (
          <div className="links-list">
            {campaigns.map((campaign) => (
              <article key={campaign.id} className="link-item-card">
                <div className="link-item-main">
                  <div className="link-item-top">
                    <Link
                      to={`/campaigns/${campaign.id}`}
                      className="campaign-title-link"
                    >
                      {campaign.name}
                    </Link>
                    <span className="click-pill">
                      {campaign.linkCount}{' '}
                      {campaign.linkCount === 1 ? 'link' : 'links'}
                    </span>
                    <span className="click-pill">
                      {campaign.clickCount}{' '}
                      {campaign.clickCount === 1 ? 'click' : 'clicks'}
                    </span>
                  </div>

                  {campaign.description && (
                    <p className="campaign-description">{campaign.description}</p>
                  )}

                  {(campaign.utmSource ||
                    campaign.utmMedium ||
                    campaign.utmCampaign) && (
                    <div className="utm-tags">
                      {campaign.utmSource && (
                        <span className="utm-tag">source: {campaign.utmSource}</span>
                      )}
                      {campaign.utmMedium && (
                        <span className="utm-tag">medium: {campaign.utmMedium}</span>
                      )}
                      {campaign.utmCampaign && (
                        <span className="utm-tag">
                          campaign: {campaign.utmCampaign}
                        </span>
                      )}
                    </div>
                  )}

                  <p className="link-meta">
                    Schedule: {formatDateRange(campaign.startsAt, campaign.endsAt)}
                  </p>
                </div>

                <div className="link-item-actions">
                  <Link
                    to={`/campaigns/${campaign.id}`}
                    className="secondary-button action-link-button"
                  >
                    View Details
                  </Link>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => openEditModal(campaign)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="danger-button"
                        disabled={deletingId === campaign.id}
                        onClick={() => {
                          void handleDelete(campaign.id);
                        }}
                      >
                        {deletingId === campaign.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="pagination-bar">
            <button
              type="button"
              className="secondary-button"
              disabled={pagination.page <= 1 || isLoading}
              onClick={() => goToPage(pagination.page - 1)}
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
              onClick={() => goToPage(pagination.page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>

      {isModalOpen && (
        <CampaignFormModal
          key={editingCampaign?.id ?? 'new'}
          campaign={editingCampaign}
          onClose={closeModal}
          onCreate={createCampaignItem}
          onUpdate={updateCampaignItem}
        />
      )}
    </div>
  );
}
