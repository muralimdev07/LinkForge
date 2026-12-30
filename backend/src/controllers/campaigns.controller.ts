import type { NextFunction, Request, Response } from 'express';
import type { ValidatedRequestData } from '../middleware/validate.js';
import {
  createCampaign,
  deleteCampaign,
  getCampaignById,
  listCampaigns,
  updateCampaign,
} from '../services/campaigns.service.js';
import type { ApiSuccessResponse } from '../types/api.types.js';
import type { TenantContext } from '../types/auth.types.js';
import type {
  CampaignDto,
  CreateCampaignInput,
  ListCampaignsQuery,
  PaginatedCampaignsData,
  UpdateCampaignInput,
} from '../types/campaigns.types.js';
import { AppError } from '../utils/appError.js';

function getTenantContext(res: Response): TenantContext {
  const tenant = res.locals.tenant as TenantContext | undefined;
  if (!tenant) {
    throw new AppError('Workspace context missing', 403, 'WORKSPACE_ACCESS_DENIED');
  }
  return tenant;
}

export async function createCampaignHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<CampaignDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<CreateCampaignInput>;
    const { workspaceId, userId } = getTenantContext(res);
    const campaign = await createCampaign(workspaceId, userId, validated.body);

    res.status(201).json({
      success: true,
      data: campaign,
    });
  } catch (error) {
    next(error);
  }
}

export async function listCampaignsHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<PaginatedCampaignsData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      ListCampaignsQuery
    >;
    const { workspaceId } = getTenantContext(res);
    const result = await listCampaigns(
      workspaceId,
      validated.query.page,
      validated.query.limit
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getCampaignByIdHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<CampaignDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      unknown,
      { id: number }
    >;
    const { workspaceId } = getTenantContext(res);
    const campaign = await getCampaignById(workspaceId, validated.params.id);

    res.status(200).json({
      success: true,
      data: campaign,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateCampaignHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<CampaignDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      UpdateCampaignInput,
      unknown,
      { id: number }
    >;
    const { workspaceId } = getTenantContext(res);
    const campaign = await updateCampaign(
      workspaceId,
      validated.params.id,
      validated.body
    );

    res.status(200).json({
      success: true,
      data: campaign,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteCampaignHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<{ id: number; deleted: true }>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      unknown,
      { id: number }
    >;
    const { workspaceId } = getTenantContext(res);
    const result = await deleteCampaign(workspaceId, validated.params.id);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
