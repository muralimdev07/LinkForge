import { useState, type FormEvent } from 'react';
import { EditLinkModal } from '../components/EditLinkModal';
import { LinksList } from '../components/LinksList';
import { ShortLinkResult } from '../components/ShortLinkResult';
import { useAuth } from '../hooks/useAuth';
import { useCampaigns } from '../hooks/useCampaigns';
import { useLinks } from '../hooks/useLinks';
import type { LinkItem } from '../types/links.types';
import { validateHttpUrl } from '../utils/urlValidation';

export function LinksPage() {
  const { activeWorkspace } = useAuth();
  const canWrite = activeWorkspace?.role !== 'viewer';

  const [originalUrl, setOriginalUrl] = useState('');
  const [title, setTitle] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingLink, setEditingLink] = useState<LinkItem | null>(null);

  const { campaigns } = useCampaigns(100);
  const {
    links,
    pagination,
    campaignFilter,
    setCampaignFilter,
    isLoading,
    isSubmitting,
    error,
    lastCreatedLink,
    createLink,
    updateLink,
    removeLink,
    goToPage,
    refresh,
  } = useLinks();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const urlError = validateHttpUrl(originalUrl);
    if (urlError) {
      setFormError(urlError);
      return;
    }

    const trimmedUrl = originalUrl.trim();
    const trimmedTitle = title.trim();
    const parsedCampaignId =
      selectedCampaignId === '' ? null : Number(selectedCampaignId);

    const created = await createLink({
      originalUrl: trimmedUrl,
      ...(trimmedTitle ? { title: trimmedTitle } : {}),
      campaignId: parsedCampaignId,
    });

    if (created) {
      setOriginalUrl('');
      setTitle('');
      setSelectedCampaignId('');
    }
  }

  const displayError = formError || error;

  return (
    <div className="links-page">
      <div className="page-header-row">
        <div className="hero-block">
          <h1>URL Shortener</h1>
          <p className="subtitle">
            Create clean, trackable short links and manage your workspace URLs.
          </p>
        </div>
        {!canWrite && <span className="readonly-pill">Read-only viewer</span>}
      </div>

      {canWrite && (
        <section className="shortener-card" aria-label="Create short link">
          <form
            className="shortener-form"
            onSubmit={(event) => {
              void handleSubmit(event);
            }}
            noValidate
          >
            <div className="form-field">
              <label htmlFor="original-url">Original URL</label>
              <input
                id="original-url"
                type="url"
                placeholder="https://example.com/product/launch-campaign"
                value={originalUrl}
                onChange={(event) => setOriginalUrl(event.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label htmlFor="link-title">
                  Title <span className="optional-label">(optional)</span>
                </label>
                <input
                  id="link-title"
                  type="text"
                  maxLength={255}
                  placeholder="Q1 Launch Landing Page"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="form-field">
                <label htmlFor="link-campaign">
                  Campaign <span className="optional-label">(optional)</span>
                </label>
                <select
                  id="link-campaign"
                  value={selectedCampaignId}
                  onChange={(event) => setSelectedCampaignId(event.target.value)}
                  disabled={isSubmitting}
                >
                  <option value="">No campaign</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {displayError && (
              <div className="form-error" role="alert">
                {displayError}
              </div>
            )}

            <div className="form-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Generating...' : 'Generate Short Link'}
              </button>
            </div>
          </form>
        </section>
      )}

      {!canWrite && error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {lastCreatedLink && <ShortLinkResult link={lastCreatedLink} />}

      <LinksList
        links={links}
        pagination={pagination}
        campaigns={campaigns}
        campaignFilter={campaignFilter}
        onCampaignFilterChange={setCampaignFilter}
        isLoading={isLoading}
        canWrite={canWrite}
        onEdit={setEditingLink}
        onDelete={removeLink}
        onPageChange={goToPage}
        onRefresh={() => {
          void refresh();
        }}
      />

      {editingLink && (
        <EditLinkModal
          key={editingLink.id}
          link={editingLink}
          campaigns={campaigns}
          onClose={() => setEditingLink(null)}
          onSave={updateLink}
        />
      )}
    </div>
  );
}
