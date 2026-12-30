import type { NextFunction, Request, Response } from 'express';
import { clearAuthCookie, setAuthCookie } from '../config/jwt.js';
import type { ValidatedRequestData } from '../middleware/validate.js';
import {
  getUserSession,
  loginUser,
  registerUser,
} from '../services/auth.service.js';
import type { ApiSuccessResponse } from '../types/api.types.js';
import type {
  AuthenticatedUserContext,
  AuthSessionData,
  LoginInput,
  RegisterInput,
} from '../types/auth.types.js';
import { AppError } from '../utils/appError.js';

export async function registerHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<AuthSessionData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<RegisterInput>;
    const { session, token } = await registerUser(validated.body);

    setAuthCookie(res, token);
    res.status(201).json({
      success: true,
      data: session,
    });
  } catch (error) {
    next(error);
  }
}

export async function loginHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<AuthSessionData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<LoginInput>;
    const { session, token } = await loginUser(validated.body);

    setAuthCookie(res, token);
    res.status(200).json({
      success: true,
      data: session,
    });
  } catch (error) {
    next(error);
  }
}

export function logoutHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<{ loggedOut: true }>>
): void {
  clearAuthCookie(res);
  res.status(200).json({
    success: true,
    data: { loggedOut: true },
  });
}

export async function getMeHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<AuthSessionData>>,
  next: NextFunction
): Promise<void> {
  try {
    const auth = res.locals.auth as AuthenticatedUserContext | undefined;
    if (!auth) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    const session = await getUserSession(auth.userId);
    res.status(200).json({
      success: true,
      data: session,
    });
  } catch (error) {
    next(error);
  }
}
