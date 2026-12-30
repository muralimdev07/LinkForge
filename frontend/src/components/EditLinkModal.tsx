import { useEffect, useState, type FormEvent } from 'react';
import type { CampaignItem } from '../types/campaigns.types';
import type { LinkItem, UpdateLinkPayload } from '../types/links.types';
import { validateHttpUrl } from '../utils/urlValidation';

interface EditLinkModalProps {
  link: LinkItem;
  campaigns?: CampaignItem[];
  onClose: () => void;
  onSave: (id: number, payload: UpdateLinkPayload) => Promise<LinkItem>;
}

export function EditLinkModal({
  link,
  campaigns = [],
  onClose,
  onSave,
}: EditLinkModalProps) {
  const [title, setTitle] = useState(link.title ?? '');
  const [originalUrl, setOriginalUrl] = useState(link.originalUrl);
  const [campaignId, setCampaignId] = useState(
    link.campaignId !== null ? String(link.campaignId) : ''
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isSaving) {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSaving, onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const urlError = validateHttpUrl(originalUrl);
    if (urlError) {
      setError(urlError);
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedUrl = originalUrl.trim();
    const parsedCampaignId = campaignId === '' ? null : Number(campaignId);

    setIsSaving(true);
    try {
      await onSave(link.id, {
        originalUrl: trimmedUrl,
        title: trimmedTitle === '' ? null : trimmedTitle,
        campaignId: parsedCampaignId,
      });
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to update link.';
      setError(message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSaving) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-link-modal-title"
      >
        <div className="modal-header">
          <h2 id="edit-link-modal-title">Edit Short Link</h2>
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={isSaving}
          >
            Close
          </button>
        </div>

        <p className="modal-meta">
          Short URL: <code>{link.shortUrl}</code> · {link.clickCount}{' '}
          {link.clickCount === 1 ? 'click' : 'clicks'} preserved
        </p>

        <form
          className="shortener-form"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          noValidate
        >
          <div className="form-field">
            <label htmlFor="edit-link-title">
              Title <span className="optional-label">(optional)</span>
            </label>
            <input
              id="edit-link-title"
              type="text"
              maxLength={255}
              placeholder="Optional label for this link"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="edit-original-url">Original URL</label>
            <input
              id="edit-original-url"
              type="url"
              placeholder="https://example.com/your-destination"
              value={originalUrl}
              onChange={(event) => setOriginalUrl(event.target.value)}
              disabled={isSaving}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="edit-link-campaign">
              Campaign <span className="optional-label">(optional)</span>
            </label>
            <select
              id="edit-link-campaign"
              value={campaignId}
              onChange={(event) => setCampaignId(event.target.value)}
              disabled={isSaving}
            >
              <option value="">No campaign</option>
              {campaigns.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
