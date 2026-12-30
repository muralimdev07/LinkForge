import { ApiStatusCard } from '../components/ApiStatusCard';
import { useAppContext } from '../hooks/useAppContext';
import { useHealthCheck } from '../hooks/useHealthCheck';

export function HomePage() {
  const { appName, apiBaseUrl } = useAppContext();
  const { health, isLoading, error, refresh } = useHealthCheck();

  return (
    <div className="home-page">
      <div className="hero-block">
        <h1>{appName}</h1>
        <p className="subtitle">
          Business-oriented URL management and analytics platform — initial full-stack setup.
        </p>
      </div>

      <ApiStatusCard
        health={health}
        isLoading={isLoading}
        error={error}
        apiBaseUrl={apiBaseUrl}
        onRefresh={() => {
          void refresh();
        }}
      />
    </div>
  );
}
