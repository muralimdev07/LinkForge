import { useCallback, useEffect, useState } from 'react';
import { fetchHealthStatus } from '../services/healthService';
import type { HealthCheckData } from '../types/api.types';

interface UseHealthCheckResult {
  health: HealthCheckData | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useHealthCheck(): UseHealthCheckResult {
  const [health, setHealth] = useState<HealthCheckData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchHealthStatus();
      setHealth(data);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to connect to backend API';
      setError(message);
      setHealth(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    fetchHealthStatus()
      .then((data) => {
        if (!isMounted) return;
        setHealth(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const message =
          err instanceof Error ? err.message : 'Failed to connect to backend API';
        setError(message);
        setHealth(null);
      })
      .finally(() => {
        if (!isMounted) return;
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return { health, isLoading, error, refresh };
}
