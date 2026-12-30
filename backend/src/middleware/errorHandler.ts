import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { logger, sanitizeUrlForLog } from '../config/logger.js';
import type { ApiErrorResponse } from '../types/api.types.js';
import { AppError } from '../utils/appError.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  const sanitizedPath = sanitizeUrlForLog(req.originalUrl || req.url);
  next(new AppError(`Route not found: ${req.method} ${sanitizedPath}`, 404, 'ROUTE_NOT_FOUND'));
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId =
    typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined;
  const route = sanitizeUrlForLog(req.originalUrl || req.url);

  if (err instanceof ZodError) {
    logger.warn(
      {
        requestId,
        method: req.method,
        route,
        statusCode: 400,
        errorCode: 'VALIDATION_ERROR',
      },
      'Request validation failed'
    );

    const response: ApiErrorResponse = {
      success: false,
      error: {
        message: 'Request validation failed',
        code: 'VALIDATION_ERROR',
        details: err.flatten(),
      },
    };
    res.status(400).json(response);
    return;
  }

  if (err instanceof AppError) {
    const logPayload = {
      requestId,
      method: req.method,
      route,
      statusCode: err.statusCode,
      errorCode: err.code,
    };

    if (err.statusCode >= 500) {
      logger.error({ ...logPayload, err }, err.message);
    } else {
      logger.warn(logPayload, err.message);
    }

    const errorPayload: ApiErrorResponse['error'] = {
      message: err.message,
      code: err.code,
    };
    if (err.details !== undefined) {
      errorPayload.details = err.details;
    }

    res.status(err.statusCode).json({
      success: false,
      error: errorPayload,
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    logger.warn(
      {
        requestId,
        method: req.method,
        route,
        statusCode: 400,
        errorCode: 'INVALID_JSON',
      },
      'Invalid JSON payload'
    );

    res.status(400).json({
      success: false,
      error: {
        message: 'Invalid JSON payload',
        code: 'INVALID_JSON',
      },
    });
    return;
  }

  logger.error(
    {
      requestId,
      method: req.method,
      route,
      statusCode: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
      err,
    },
    'Unhandled internal server error'
  );

  const message =
    env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err instanceof Error
        ? err.message
        : 'Internal server error';

  res.status(500).json({
    success: false,
    error: {
      message,
      code: 'INTERNAL_SERVER_ERROR',
    },
  });
}
