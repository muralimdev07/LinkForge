import { useEffect, useState, type FormEvent } from 'react';
import type {
  CampaignItem,
  CreateCampaignPayload,
  UpdateCampaignPayload,
} from '../types/campaigns.types';

interface CampaignFormModalProps {
  campaign?: CampaignItem | null;
  onClose: () => void;
  onCreate: (payload: CreateCampaignPayload) => Promise<CampaignItem>;
  onUpdate: (id: number, payload: UpdateCampaignPayload) => Promise<CampaignItem>;
}

function toDateTimeLocalValue(isoString: string | null | undefined): string {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CampaignFormModal({
  campaign,
  onClose,
  onCreate,
  onUpdate,
}: CampaignFormModalProps) {
  const isEditing = Boolean(campaign);

  const [name, setName] = useState(campaign?.name ?? '');
  const [description, setDescription] = useState(campaign?.description ?? '');
  const [utmSource, setUtmSource] = useState(campaign?.utmSource ?? '');
  const [utmMedium, setUtmMedium] = useState(campaign?.utmMedium ?? '');
  const [utmCampaign, setUtmCampaign] = useState(campaign?.utmCampaign ?? '');
  const [startsAt, setStartsAt] = useState(
    toDateTimeLocalValue(campaign?.startsAt)
  );
  const [endsAt, setEndsAt] = useState(toDateTimeLocalValue(campaign?.endsAt));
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

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Campaign name must be at least 2 characters.');
      return;
    }

    const startsIso = startsAt ? new Date(startsAt).toISOString() : null;
    const endsIso = endsAt ? new Date(endsAt).toISOString() : null;

    if (startsIso && endsIso && new Date(endsIso).getTime() < new Date(startsIso).getTime()) {
      setError('End date cannot be earlier than start date.');
      return;
    }

    const normalizeOptional = (val: string): string | null => {
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    };

    setIsSaving(true);
    try {
      if (campaign) {
        await onUpdate(campaign.id, {
          name: trimmedName,
          description: normalizeOptional(description),
          utmSource: normalizeOptional(utmSource),
          utmMedium: normalizeOptional(utmMedium),
          utmCampaign: normalizeOptional(utmCampaign),
          startsAt: startsIso,
          endsAt: endsIso,
        });
      } else {
        await onCreate({
          name: trimmedName,
          description: normalizeOptional(description),
          utmSource: normalizeOptional(utmSource),
          utmMedium: normalizeOptional(utmMedium),
          utmCampaign: normalizeOptional(utmCampaign),
          startsAt: startsIso,
          endsAt: endsIso,
        });
      }
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to save campaign.';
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
        className="modal-dialog modal-dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="campaign-modal-title"
      >
        <div className="modal-header">
          <h2 id="campaign-modal-title">
            {isEditing ? 'Edit Campaign' : 'Create Campaign'}
          </h2>
          <button
            type="button"
            className="secondary-button"
            onClick={onClose}
            disabled={isSaving}
          >
            Close
          </button>
        </div>

        <form
          className="shortener-form"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          noValidate
        >
          <div className="form-field">
            <label htmlFor="campaign-name">Campaign Name</label>
            <input
              id="campaign-name"
              type="text"
              maxLength={150}
              placeholder="Q2 Product Launch"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={isSaving}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="campaign-description">
              Description <span className="optional-label">(optional)</span>
            </label>
            <textarea
              id="campaign-description"
              rows={3}
              maxLength={5000}
              placeholder="Brief summary of this marketing campaign"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={isSaving}
            />
          </div>

          <div className="form-grid-3">
            <div className="form-field">
              <label htmlFor="campaign-utm-source">
                UTM Source <span className="optional-label">(optional)</span>
              </label>
              <input
                id="campaign-utm-source"
                type="text"
                maxLength={100}
                placeholder="newsletter"
                value={utmSource}
                onChange={(event) => setUtmSource(event.target.value)}
                disabled={isSaving}
              />
            </div>

            <div className="form-field">
              <label htmlFor="campaign-utm-medium">
                UTM Medium <span className="optional-label">(optional)</span>
              </label>
              <input
                id="campaign-utm-medium"
                type="text"
                maxLength={100}
                placeholder="email"
                value={utmMedium}
                onChange={(event) => setUtmMedium(event.target.value)}
                disabled={isSaving}
              />
            </div>

            <div className="form-field">
              <label htmlFor="campaign-utm-campaign">
                UTM Campaign <span className="optional-label">(optional)</span>
              </label>
              <input
                id="campaign-utm-campaign"
                type="text"
                maxLength={150}
                placeholder="spring_launch"
                value={utmCampaign}
                onChange={(event) => setUtmCampaign(event.target.value)}
                disabled={isSaving}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label htmlFor="campaign-starts-at">
                Start Date <span className="optional-label">(optional)</span>
              </label>
              <input
                id="campaign-starts-at"
                type="datetime-local"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
                disabled={isSaving}
              />
            </div>

            <div className="form-field">
              <label htmlFor="campaign-ends-at">
                End Date <span className="optional-label">(optional)</span>
              </label>
              <input
                id="campaign-ends-at"
                type="datetime-local"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
                disabled={isSaving}
              />
            </div>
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
              {isSaving
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Create Campaign'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
