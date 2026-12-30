import type { NextFunction, Request, Response } from 'express';
import { appBaseUrl } from '../config/env.js';
import type { ValidatedRequestData } from '../middleware/validate.js';
import {
  createLink,
  deleteLink,
  getLinkById,
  listLinks,
  resolveAndRecordClick,
  updateLink,
} from '../services/links.service.js';
import type { ApiSuccessResponse } from '../types/api.types.js';
import type { TenantContext } from '../types/auth.types.js';
import type {
  CreateLinkInput,
  LinkDto,
  ListLinksQuery,
  PaginatedLinksData,
  UpdateLinkInput,
} from '../types/links.types.js';
import { AppError } from '../utils/appError.js';

function getTenantContext(res: Response): TenantContext {
  const tenant = res.locals.tenant as TenantContext | undefined;
  if (!tenant) {
    throw new AppError('Workspace context missing', 403, 'WORKSPACE_ACCESS_DENIED');
  }
  return tenant;
}

export async function createLinkHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<LinkDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<CreateLinkInput>;
    const { workspaceId, userId } = getTenantContext(res);
    const link = await createLink(
      workspaceId,
      userId,
      validated.body,
      appBaseUrl
    );

    res.status(201).json({
      success: true,
      data: link,
    });
  } catch (error) {
    next(error);
  }
}

export async function listLinksHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<PaginatedLinksData>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      ListLinksQuery
    >;
    const { workspaceId } = getTenantContext(res);
    const result = await listLinks(
      workspaceId,
      validated.query.page,
      validated.query.limit,
      appBaseUrl,
      validated.query.campaignId
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getLinkByIdHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<LinkDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      unknown,
      { id: number }
    >;
    const { workspaceId } = getTenantContext(res);
    const link = await getLinkById(
      workspaceId,
      validated.params.id,
      appBaseUrl
    );

    res.status(200).json({
      success: true,
      data: link,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateLinkHandler(
  _req: Request,
  res: Response<ApiSuccessResponse<LinkDto>>,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      UpdateLinkInput,
      unknown,
      { id: number }
    >;
    const { workspaceId } = getTenantContext(res);
    const link = await updateLink(
      workspaceId,
      validated.params.id,
      validated.body,
      appBaseUrl
    );

    res.status(200).json({
      success: true,
      data: link,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteLinkHandler(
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
    const result = await deleteLink(workspaceId, validated.params.id);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function redirectShortCodeHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const validated = res.locals.validated as ValidatedRequestData<
      unknown,
      unknown,
      { shortCode: string }
    >;

    const recordClick = req.method.toUpperCase() !== 'HEAD';
    const targetUrl = await resolveAndRecordClick(
      validated.params.shortCode,
      {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        referrer: req.get('referer'),
      },
      recordClick
    );

    res.set('Cache-Control', 'no-store');
    res.redirect(302, targetUrl);
  } catch (error) {
    next(error);
  }
}
