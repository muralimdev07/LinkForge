import type { HealthCheckData } from '../types/api.types';

interface ApiStatusCardProps {
  health: HealthCheckData | null;
  isLoading: boolean;
  error: string | null;
  apiBaseUrl: string;
  onRefresh: () => void;
}

export function ApiStatusCard({
  health,
  isLoading,
  error,
  apiBaseUrl,
  onRefresh,
}: ApiStatusCardProps) {
  return (
    <section className="status-card" aria-label="Backend API connection status">
      <div className="status-card-header">
        <h2>Backend Connectivity</h2>
        <button
          type="button"
          className="refresh-button"
          onClick={onRefresh}
          disabled={isLoading}
        >
          {isLoading ? 'Checking...' : 'Re-check'}
        </button>
      </div>

      <p className="status-meta">
        API Base URL: <code>{apiBaseUrl}</code>
      </p>

      {isLoading && <p className="status-badge status-loading">Connecting to API...</p>}

      {!isLoading && error && (
        <div className="status-error" role="alert">
          <p className="status-badge status-disconnected">API Disconnected</p>
          <p>{error}</p>
        </div>
      )}

      {!isLoading && !error && health && (
        <dl className="status-details">
          <div>
            <dt>API Status</dt>
            <dd
              className={
                health.status === 'ok' ? 'status-connected' : 'status-warning'
              }
            >
              {health.status.toUpperCase()}
            </dd>
          </div>
          <div>
            <dt>Service</dt>
            <dd>{health.service}</dd>
          </div>
          <div>
            <dt>Environment</dt>
            <dd>{health.environment}</dd>
          </div>
          <div>
            <dt>Database</dt>
            <dd
              className={
                health.database.status === 'connected'
                  ? 'status-connected'
                  : 'status-warning'
              }
            >
              {health.database.name} ({health.database.status})
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
