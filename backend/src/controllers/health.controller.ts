import type { NextFunction, Request, Response } from 'express';
import { getHealthStatus } from '../services/health.service.js';
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  HealthCheckData,
} from '../types/api.types.js';

interface DegradedHealthResponse extends ApiErrorResponse {
  data: HealthCheckData;
}

export async function getHealth(
  _req: Request,
  res: Response<ApiSuccessResponse<HealthCheckData> | DegradedHealthResponse>,
  next: NextFunction
): Promise<void> {
  try {
    const data = await getHealthStatus();
    if (data.status !== 'ok') {
      res.status(503).json({
        success: false,
        data,
        error: {
          message: 'Database connection unavailable',
          code: 'DATABASE_UNAVAILABLE',
        },
      });
      return;
    }

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}
