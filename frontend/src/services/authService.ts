import type { ApiSuccessResponse } from '../types/api.types';
import type {
  AuthSessionData,
  LoginPayload,
  RegisterPayload,
} from '../types/auth.types';
import { apiClient } from './apiClient';

export async function registerUser(payload: RegisterPayload): Promise<AuthSessionData> {
  const response = await apiClient.post<ApiSuccessResponse<AuthSessionData>>(
    '/auth/register',
    payload
  );
  return response.data.data;
}

export async function loginUser(payload: LoginPayload): Promise<AuthSessionData> {
  const response = await apiClient.post<ApiSuccessResponse<AuthSessionData>>(
    '/auth/login',
    payload
  );
  return response.data.data;
}

export async function logoutUser(): Promise<void> {
  await apiClient.post<ApiSuccessResponse<{ loggedOut: true }>>('/auth/logout');
}

export async function fetchCurrentUser(): Promise<AuthSessionData> {
  const response = await apiClient.get<ApiSuccessResponse<AuthSessionData>>('/auth/me');
  return response.data.data;
}
