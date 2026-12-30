import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ClickTrendChart } from '../components/ClickTrendChart';
import { useAnalytics } from '../hooks/useAnalytics';
import { useAuth } from '../hooks/useAuth';
import type { AnalyticsPreset, TrendGranularity } from '../types/analytics.types';

const PRESET_OPTIONS: Array<{ value: AnalyticsPreset; label: string }> = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

const GRANULARITY_OPTIONS: Array<{ value: TrendGranularity; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

export function AnalyticsPage() {
  const { activeWorkspace } = useAuth();
  const {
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
  } = useAnalytics();

  const [fromDraft, setFromDraft] = useState(customFrom);
  const [toDraft, setToDraft] = useState(customTo);
  const [rangeError, setRangeError] = useState<string | null>(null);

  function handleApplyCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRangeError(null);

    if (!fromDraft && !toDraft) {
      setRangeError('Select at least a start or end date.');
      return;
    }

    if (fromDraft && toDraft && fromDraft > toDraft) {
      setRangeError('End date cannot be earlier than start date.');
      return;
    }

    applyCustomRange(fromDraft, toDraft);
  }

  return (
    <div className="analytics-page">
      <div className="page-header-row">
        <div className="hero-block">
          <h1>Analytics & Insights</h1>
          <p className="subtitle">
            Performance overview and click trends for{' '}
            <strong>{activeWorkspace?.name ?? 'your workspace'}</strong>.
          </p>
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={refresh}
          disabled={isLoading}
        >
          {isLoading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <section className="shortener-card analytics-filter-bar" aria-label="Date range selector">
        <div className="preset-buttons" role="group" aria-label="Date presets">
          {PRESET_OPTIONS.map((option) => {
            const active = !isCustomRange && preset === option.value;
            return (
              <button
                key={option.value}
                type="button"
                className={active ? 'primary-button' : 'secondary-button'}
                onClick={() => {
                  setRangeError(null);
                  setPresetRange(option.value);
                }}
                disabled={isLoading}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <form className="custom-range-form" onSubmit={handleApplyCustom}>
          <div className="custom-range-inputs">
            <label htmlFor="analytics-from">
              <span className="optional-label">From</span>
              <input
                id="analytics-from"
                type="date"
                value={fromDraft}
                onChange={(event) => setFromDraft(event.target.value)}
                disabled={isLoading}
              />
            </label>
            <label htmlFor="analytics-to">
              <span className="optional-label">To</span>
              <input
                id="analytics-to"
                type="date"
                value={toDraft}
                onChange={(event) => setToDraft(event.target.value)}
                disabled={isLoading}
              />
            </label>
          </div>
          <button type="submit" className="secondary-button" disabled={isLoading}>
            Apply Range
          </button>
        </form>

        {rangeError && (
          <div className="form-error" role="alert">
            {rangeError}
          </div>
        )}
      </section>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      <section className="kpi-grid" aria-label="Workspace overview metrics">
        <article className="kpi-card">
          <span className="kpi-label">Total Links</span>
          <strong className="kpi-value">
            {isLoading && !overview ? '—' : (overview?.totalLinks ?? 0)}
          </strong>
          <span className="kpi-caption">Workspace short links</span>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Active Links</span>
          <strong className="kpi-value">
            {isLoading && !overview ? '—' : (overview?.activeLinks ?? 0)}
          </strong>
          <span className="kpi-caption">Non-expired & enabled</span>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Clicks (Selected Range)</span>
          <strong className="kpi-value">
            {isLoading && !overview ? '—' : (overview?.clicksInRange ?? 0)}
          </strong>
          <span className="kpi-caption">
            {overview
              ? `${overview.totalClicks} all-time · ${overview.botClicksInRange} bot filtered`
              : 'Human clicks in range'}
          </span>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Total Campaigns</span>
          <strong className="kpi-value">
            {isLoading && !overview ? '—' : (overview?.totalCampaigns ?? 0)}
          </strong>
          <span className="kpi-caption">Active marketing groups</span>
        </article>
      </section>

      <section className="shortener-card" aria-label="Click trends">
        <div className="links-section-header">
          <div>
            <h2>Click Trends</h2>
            <p className="section-caption">
              Non-bot click volume across the selected period
            </p>
          </div>
          <div className="preset-buttons" role="group" aria-label="Trend granularity">
            {GRANULARITY_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={
                  granularity === option.value ? 'primary-button' : 'secondary-button'
                }
                onClick={() => setGranularity(option.value)}
                disabled={isLoading}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading && !trends ? (
          <div className="empty-state">Loading click trends...</div>
        ) : (
          <ClickTrendChart
            points={trends?.series ?? []}
            granularity={granularity}
          />
        )}

        {trends && (trends.weeklySummary.length > 0 || trends.monthlySummary.length > 0) && (
          <div className="trend-summaries-grid">
            <div className="summary-mini-card">
              <h3>Weekly Summary</h3>
              {trends.weeklySummary.length === 0 ? (
                <p className="section-caption">No clicks in range.</p>
              ) : (
                <ul className="summary-list">
                  {trends.weeklySummary.slice(-4).map((w) => (
                    <li key={w.period}>
                      <span>Week of {w.period}</span>
                      <strong>{w.clicks}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="summary-mini-card">
              <h3>Monthly Summary</h3>
              {trends.monthlySummary.length === 0 ? (
                <p className="section-caption">No clicks in range.</p>
              ) : (
                <ul className="summary-list">
                  {trends.monthlySummary.slice(-4).map((m) => (
                    <li key={m.period}>
                      <span>{m.period}</span>
                      <strong>{m.clicks}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="shortener-card" aria-label="Top performing links">
        <div className="links-section-header">
          <div>
            <h2>Top Performing Links</h2>
            <p className="section-caption">
              Ranked by non-bot clicks within the selected date range
            </p>
          </div>
        </div>

        {isLoading && topLinks.length === 0 ? (
          <div className="empty-state">Loading top links...</div>
        ) : topLinks.length === 0 ? (
          <div className="empty-state">
            No links exist in this workspace yet. Create a link on the Shortener page to
            start tracking clicks.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>Short URL</th>
                  <th>Destination URL</th>
                  <th>Status</th>
                  <th className="numeric-col">Total Clicks</th>
                </tr>
              </thead>
              <tbody>
                {topLinks.map((link) => (
                  <tr key={link.id}>
                    <td>
                      <div className="table-link-cell">
                        {link.title && (
                          <strong className="table-link-title">{link.title}</strong>
                        )}
                        <a
                          href={link.shortUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="short-url-link"
                        >
                          {link.shortUrl}
                        </a>
                      </div>
                    </td>
                    <td>
                      <span className="table-dest-url" title={link.originalUrl}>
                        {link.originalUrl}
                      </span>
                    </td>
                    <td>
                      <span
                        className={
                          link.isActive
                            ? 'status-badge status-connected'
                            : 'status-badge status-disconnected'
                        }
                      >
                        {link.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="numeric-col">
                      <strong>{link.totalClicks}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="shortener-card" aria-label="Campaign performance">
        <div className="links-section-header">
          <div>
            <h2>Campaign Performance</h2>
            <p className="section-caption">
              Associated links and click totals per workspace campaign
            </p>
          </div>
        </div>

        {isLoading && campaignPerformance.length === 0 ? (
          <div className="empty-state">Loading campaign performance...</div>
        ) : campaignPerformance.length === 0 ? (
          <div className="empty-state">
            No campaigns created in this workspace yet.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="analytics-table">
              <thead>
                <tr>
                  <th>Campaign Name</th>
                  <th>UTM Tags</th>
                  <th className="numeric-col">Links</th>
                  <th className="numeric-col">Total Clicks</th>
                </tr>
              </thead>
              <tbody>
                {campaignPerformance.map((campaign) => (
                  <tr key={campaign.id}>
                    <td>
                      <Link
                        to={`/campaigns/${campaign.id}`}
                        className="campaign-title-link"
                      >
                        {campaign.name}
                      </Link>
                    </td>
                    <td>
                      {campaign.utmSource ||
                      campaign.utmMedium ||
                      campaign.utmCampaign ? (
                        <div className="utm-tags">
                          {campaign.utmSource && (
                            <span className="utm-tag">{campaign.utmSource}</span>
                          )}
                          {campaign.utmMedium && (
                            <span className="utm-tag">{campaign.utmMedium}</span>
                          )}
                          {campaign.utmCampaign && (
                            <span className="utm-tag">{campaign.utmCampaign}</span>
                          )}
                        </div>
                      ) : (
                        <span className="section-caption">—</span>
                      )}
                    </td>
                    <td className="numeric-col">{campaign.linkCount}</td>
                    <td className="numeric-col">
                      <strong>{campaign.totalClicks}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
