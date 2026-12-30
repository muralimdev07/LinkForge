import type { ApiSuccessResponse, HealthCheckData } from '../types/api.types';
import { apiClient } from './apiClient';

interface HealthPayload {
  success: boolean;
  data: HealthCheckData;
}

export async function fetchHealthStatus(): Promise<HealthCheckData> {
  const response = await apiClient.get<ApiSuccessResponse<HealthCheckData> | HealthPayload>(
    '/health',
    {
      validateStatus: (status) => status === 200 || status === 503,
    }
  );
  return response.data.data;
}
