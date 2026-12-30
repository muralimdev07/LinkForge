import type { NextFunction, Request, Response } from 'express';
import type { ValidatedRequestData } from '../middleware/validate.js';
import {
  getCampaignPerformance,
  getTopPerformingLinks,
  getWorkspaceClickTrends,
  getWorkspaceOverview,
} from '../services/analytics.service.js';
import type {
  AnalyticsDateRange,
  AnalyticsListQueryInput,
  AnalyticsOverviewDto,
  AnalyticsQueryInput,
  AnalyticsTrendsQueryInput,
  CampaignPerformanceDto,
  ClickTrendsDto,
  TopLinkDto,
} from '../types/analytics.types.js';
import type { ApiSuccessResponse } from '../types/api.types.js';
import type { TenantContext } from '../types/auth.types.js';
import { AppError } from '../utils/appError.js';

function getTenantContext(res: Response): TenantContext {
  const tenant = res.locals.tenant as TenantContext | undefined;
  if (!tenant) {
    throw new AppError('Workspace context missing', 403, 'WORKSPACE_ACCESS_DENIED');
  }
  return tenant;
}

export async function getAnalyticsOverviewHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<AnalyticsOverviewDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      AnalyticsQueryInput
    >;
    const { workspaceId } = getTenantContext(res);
    const data = await getWorkspaceOverview(workspaceId, validated.query);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getAnalyticsTrendsHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<ClickTrendsDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      AnalyticsTrendsQueryInput
    >;
    const { workspaceId } = getTenantContext(res);
    const data = await getWorkspaceClickTrends(workspaceId, validated.query);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getTopLinksHandler(
  _req: Request,
  res: Response<
    ApiSuccessResponse<{ range: AnalyticsDateRange; items: TopLinkDto[] }>
  >,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      AnalyticsListQueryInput
    >;
    const { workspaceId } = getTenantContext(res);
    const data = await getTopPerformingLinks(
      workspaceId,
      validated.query,
      validated.query.limit
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getCampaignPerformanceHandler(
  _req: Request,
  res: Response<
    ApiSuccessResponse<{
      range: AnalyticsDateRange;
      items: CampaignPerformanceDto[];
    }>
  >,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      AnalyticsListQueryInput
    >;
    const { workspaceId } = getTenantContext(res);
    const data = await getCampaignPerformance(
      workspaceId,
      validated.query,
      validated.query.limit
    );
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
