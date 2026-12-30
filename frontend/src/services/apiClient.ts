import axios, { AxiosError } from 'axios';
import type { ApiErrorResponse } from '../types/api.types';
import { clientEnv } from '../utils/env';

let activeWorkspaceId: number | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiWorkspaceId(workspaceId: number | null): void {
  activeWorkspaceId = workspaceId;
}

export function setApiUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiClientError extends Error {
  public readonly statusCode: number | undefined;
  public readonly code: string;

  constructor(message: string, statusCode?: number, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const apiClient = axios.create({
  baseURL: clientEnv.apiUrl,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  if (activeWorkspaceId !== null) {
    config.headers.set('X-Workspace-Id', String(activeWorkspaceId));
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorResponse>) => {
    const requestUrl = error.config?.url ?? '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/me');

    if (error.response?.status === 401 && !isAuthEndpoint) {
      unauthorizedHandler?.();
    }

    const apiError = error.response?.data?.error;
    const message =
      apiError?.message ||
      error.message ||
      'An unexpected error occurred while communicating with the server.';
    const code = apiError?.code || error.code || 'NETWORK_ERROR';

    return Promise.reject(
      new ApiClientError(message, error.response?.status, code)
    );
  }
);
