import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EditLinkModal } from '../components/EditLinkModal';
import { LinksList } from '../components/LinksList';
import { ShortLinkResult } from '../components/ShortLinkResult';
import { useAuth } from '../hooks/useAuth';
import { useCampaigns } from '../hooks/useCampaigns';
import { useLinks } from '../hooks/useLinks';
import { fetchCampaignById } from '../services/campaignsService';
import type { CampaignItem } from '../types/campaigns.types';
import type { LinkItem, UpdateLinkPayload } from '../types/links.types';
import { validateHttpUrl } from '../utils/urlValidation';

export function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const parsedId = Number(id);
  const validCampaignId =
    Number.isInteger(parsedId) && parsedId > 0 ? parsedId : undefined;

  const { activeWorkspace } = useAuth();
  const canWrite = activeWorkspace?.role !== 'viewer';

  const [campaign, setCampaign] = useState<CampaignItem | null>(null);
  const [campaignLoading, setCampaignLoading] = useState<boolean>(true);
  const [campaignError, setCampaignError] = useState<string | null>(null);

  const [originalUrl, setOriginalUrl] = useState('');
  const [title, setTitle] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState<LinkItem | null>(null);

  const { campaigns } = useCampaigns(100);
  const {
    links,
    pagination,
    isLoading: linksLoading,
    isSubmitting,
    error: linksError,
    lastCreatedLink,
    createLink,
    updateLink,
    removeLink,
    goToPage,
    refresh: refreshLinks,
  } = useLinks(
    validCampaignId !== undefined ? { fixedCampaignId: validCampaignId } : undefined
  );

  const loadCampaign = useCallback(async () => {
    if (validCampaignId === undefined) {
      setCampaign(null);
      setCampaignError('Invalid campaign ID.');
      setCampaignLoading(false);
      return;
    }

    try {
      const data = await fetchCampaignById(validCampaignId);
      setCampaign(data);
      setCampaignError(null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load campaign.';
      setCampaignError(message);
      setCampaign(null);
    } finally {
      setCampaignLoading(false);
    }
  }, [validCampaignId]);

  useEffect(() => {
    let isMounted = true;
    if (validCampaignId === undefined) {
      return;
    }

    fetchCampaignById(validCampaignId)
      .then((data) => {
        if (!isMounted) return;
        setCampaign(data);
        setCampaignError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const message =
          err instanceof Error ? err.message : 'Unable to load campaign.';
        setCampaignError(message);
        setCampaign(null);
      })
      .finally(() => {
        if (!isMounted) return;
        setCampaignLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [validCampaignId, activeWorkspace?.id]);

  async function handleCreateLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (validCampaignId === undefined) return;

    const urlError = validateHttpUrl(originalUrl);
    if (urlError) {
      setFormError(urlError);
      return;
    }

    const trimmedTitle = title.trim();
    const created = await createLink({
      originalUrl: originalUrl.trim(),
      ...(trimmedTitle ? { title: trimmedTitle } : {}),
      campaignId: validCampaignId,
    });

    if (created) {
      setOriginalUrl('');
      setTitle('');
      await loadCampaign();
    }
  }

  async function handleSaveEdit(
    linkId: number,
    payload: UpdateLinkPayload
  ): Promise<LinkItem> {
    const updated = await updateLink(linkId, payload);
    await loadCampaign();
    return updated;
  }

  async function handleDetach(linkId: number): Promise<void> {
    await updateLink(linkId, { campaignId: null });
    await loadCampaign();
  }

  async function handleDelete(linkId: number): Promise<boolean> {
    const deleted = await removeLink(linkId);
    if (deleted) {
      await loadCampaign();
    }
    return deleted;
  }

  if (validCampaignId === undefined) {
    return (
      <div className="campaigns-page">
        <Link to="/campaigns" className="back-link">
          ← Back to Campaigns
        </Link>
        <div className="form-error" role="alert">
          Invalid campaign ID.
        </div>
      </div>
    );
  }

  if (campaignLoading) {
    return (
      <div className="campaigns-page">
        <Link to="/campaigns" className="back-link">
          ← Back to Campaigns
        </Link>
        <div className="empty-state">Loading campaign details...</div>
      </div>
    );
  }

  if (campaignError || !campaign) {
    return (
      <div className="campaigns-page">
        <Link to="/campaigns" className="back-link">
          ← Back to Campaigns
        </Link>
        <div className="form-error" role="alert">
          {campaignError || 'Campaign not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="campaigns-page">
      <Link to="/campaigns" className="back-link">
        ← Back to Campaigns
      </Link>

      <section className="status-card" aria-label="Campaign overview">
        <div className="page-header-row">
          <div>
            <h1 className="detail-heading">{campaign.name}</h1>
            {campaign.description && (
              <p className="subtitle">{campaign.description}</p>
            )}
          </div>
          {!canWrite && <span className="readonly-pill">Read-only viewer</span>}
        </div>

        {(campaign.utmSource || campaign.utmMedium || campaign.utmCampaign) && (
          <div className="utm-tags detail-utm-tags">
            {campaign.utmSource && (
              <span className="utm-tag">source: {campaign.utmSource}</span>
            )}
            {campaign.utmMedium && (
              <span className="utm-tag">medium: {campaign.utmMedium}</span>
            )}
            {campaign.utmCampaign && (
              <span className="utm-tag">campaign: {campaign.utmCampaign}</span>
            )}
          </div>
        )}

        <dl className="status-details detail-metrics">
          <div>
            <dt>Total Links</dt>
            <dd>{campaign.linkCount}</dd>
          </div>
          <div>
            <dt>Total Clicks</dt>
            <dd>{campaign.clickCount}</dd>
          </div>
          <div>
            <dt>Start Date</dt>
            <dd>
              {campaign.startsAt
                ? new Date(campaign.startsAt).toLocaleString()
                : 'Not set'}
            </dd>
          </div>
          <div>
            <dt>End Date</dt>
            <dd>
              {campaign.endsAt
                ? new Date(campaign.endsAt).toLocaleString()
                : 'Not set'}
            </dd>
          </div>
        </dl>
      </section>

      {canWrite && (
        <section className="shortener-card" aria-label="Add link to campaign">
          <h2 className="card-subheading">Create Link in Campaign</h2>
          <form
            className="shortener-form"
            onSubmit={(event) => {
              void handleCreateLink(event);
            }}
            noValidate
          >
            <div className="form-field">
              <label htmlFor="campaign-link-url">Original URL</label>
              <input
                id="campaign-link-url"
                type="url"
                placeholder="https://example.com/campaign-landing"
                value={originalUrl}
                onChange={(event) => setOriginalUrl(event.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="campaign-link-title">
                Title <span className="optional-label">(optional)</span>
              </label>
              <input
                id="campaign-link-title"
                type="text"
                maxLength={255}
                placeholder="Campaign landing link"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={isSubmitting}
              />
            </div>

            {(formError || linksError) && (
              <div className="form-error" role="alert">
                {formError || linksError}
              </div>
            )}

            <div className="form-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Creating...' : 'Create Campaign Link'}
              </button>
            </div>
          </form>
        </section>
      )}

      {lastCreatedLink && <ShortLinkResult link={lastCreatedLink} />}

      <LinksList
        links={links}
        pagination={pagination}
        campaigns={campaigns}
        isLoading={linksLoading}
        canWrite={canWrite}
        onEdit={setEditingLink}
        onDetach={canWrite ? handleDetach : undefined}
        onDelete={handleDelete}
        onPageChange={goToPage}
        onRefresh={() => {
          void refreshLinks();
          void loadCampaign();
        }}
      />

      {editingLink && (
        <EditLinkModal
          key={editingLink.id}
          link={editingLink}
          campaigns={campaigns}
          onClose={() => setEditingLink(null)}
          onSave={handleSaveEdit}
        />
      )}
    </div>
  );
}
