import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/database.js';
import type {
  CampaignDto,
  CreateCampaignInput,
  PaginatedCampaignsData,
  UpdateCampaignInput,
} from '../types/campaigns.types.js';
import { AppError } from '../utils/appError.js';

interface CampaignMetricsRow extends RowDataPacket {
  id: number;
  workspace_id: number;
  created_by: number;
  name: string;
  description: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  starts_at: Date | null;
  ends_at: Date | null;
  link_count: number;
  click_count: number;
  bot_click_count: number;
  created_at: Date;
  updated_at: Date;
}

interface ExistingDatesRow extends RowDataPacket {
  id: number;
  starts_at: Date | null;
  ends_at: Date | null;
}

interface CountRow extends RowDataPacket {
  total: number;
}

function mapCampaignRowToDto(row: CampaignMetricsRow): CampaignDto {
  return {
    id: Number(row.id),
    workspaceId: Number(row.workspace_id),
    createdBy: Number(row.created_by),
    name: row.name,
    description: row.description,
    utmSource: row.utm_source,
    utmMedium: row.utm_medium,
    utmCampaign: row.utm_campaign,
    startsAt: row.starts_at ? new Date(row.starts_at).toISOString() : null,
    endsAt: row.ends_at ? new Date(row.ends_at).toISOString() : null,
    linkCount: Number(row.link_count ?? 0),
    clickCount: Number(row.click_count ?? 0),
    botClickCount: Number(row.bot_click_count ?? 0),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function isDuplicateEntryError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'ER_DUP_ENTRY'
  );
}

/**
 * Ensures the given campaignId exists inside the caller's workspace.
 * Prevents cross-workspace campaign assignment on links.
 */
export async function assertCampaignInWorkspace(
  workspaceId: number,
  campaignId: number
): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM campaigns WHERE id = ? AND workspace_id = ? LIMIT 1',
    [campaignId, workspaceId]
  );

  if (rows.length === 0) {
    throw new AppError(
      'Campaign not found in active workspace',
      404,
      'CAMPAIGN_NOT_FOUND'
    );
  }
}

export async function createCampaign(
  workspaceId: number,
  userId: number,
  input: CreateCampaignInput
): Promise<CampaignDto> {
  const startsAtDate =
    input.startsAt !== undefined && input.startsAt !== null
      ? new Date(input.startsAt)
      : null;
  const endsAtDate =
    input.endsAt !== undefined && input.endsAt !== null
      ? new Date(input.endsAt)
      : null;

  try {
    const [result] = await pool.query<ResultSetHeader>(
      `INSERT INTO campaigns (
        workspace_id,
        created_by,
        name,
        description,
        utm_source,
        utm_medium,
        utm_campaign,
        starts_at,
        ends_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        workspaceId,
        userId,
        input.name,
        input.description ?? null,
        input.utmSource ?? null,
        input.utmMedium ?? null,
        input.utmCampaign ?? null,
        startsAtDate,
        endsAtDate,
      ]
    );

    return await getCampaignById(workspaceId, Number(result.insertId));
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      throw new AppError(
        'A campaign with this name already exists in the workspace',
        409,
        'CAMPAIGN_NAME_EXISTS'
      );
    }
    throw error;
  }
}

export async function listCampaigns(
  workspaceId: number,
  page: number,
  limit: number
): Promise<PaginatedCampaignsData> {
  const offset = (page - 1) * limit;

  const [countRows] = await pool.query<CountRow[]>(
    'SELECT COUNT(*) AS total FROM campaigns WHERE workspace_id = ?',
    [workspaceId]
  );
  const totalItems = Number(countRows[0]?.total ?? 0);

  const [rows] = await pool.query<CampaignMetricsRow[]>(
    `SELECT
       c.id,
       c.workspace_id,
       c.created_by,
       c.name,
       c.description,
       c.utm_source,
       c.utm_medium,
       c.utm_campaign,
       c.starts_at,
       c.ends_at,
       c.created_at,
       c.updated_at,
       COUNT(DISTINCT l.id) AS link_count,
       COUNT(CASE WHEN cl.id IS NOT NULL AND (cl.device_type IS NULL OR cl.device_type <> 'bot') THEN cl.id END) AS click_count,
       COUNT(CASE WHEN cl.device_type = 'bot' THEN cl.id END) AS bot_click_count
     FROM campaigns c
     LEFT JOIN links l
       ON l.campaign_id = c.id AND l.workspace_id = c.workspace_id
     LEFT JOIN clicks cl
       ON cl.link_id = l.id AND cl.workspace_id = l.workspace_id
     WHERE c.workspace_id = ?
     GROUP BY c.id
     ORDER BY c.created_at DESC, c.id DESC
     LIMIT ? OFFSET ?`,
    [workspaceId, limit, offset]
  );

  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

  return {
    items: rows.map(mapCampaignRowToDto),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
    },
  };
}

export async function getCampaignById(
  workspaceId: number,
  campaignId: number
): Promise<CampaignDto> {
  const [rows] = await pool.query<CampaignMetricsRow[]>(
    `SELECT
       c.id,
       c.workspace_id,
       c.created_by,
       c.name,
       c.description,
       c.utm_source,
       c.utm_medium,
       c.utm_campaign,
       c.starts_at,
       c.ends_at,
       c.created_at,
       c.updated_at,
       COUNT(DISTINCT l.id) AS link_count,
       COUNT(CASE WHEN cl.id IS NOT NULL AND (cl.device_type IS NULL OR cl.device_type <> 'bot') THEN cl.id END) AS click_count,
       COUNT(CASE WHEN cl.device_type = 'bot' THEN cl.id END) AS bot_click_count
     FROM campaigns c
     LEFT JOIN links l
       ON l.campaign_id = c.id AND l.workspace_id = c.workspace_id
     LEFT JOIN clicks cl
       ON cl.link_id = l.id AND cl.workspace_id = l.workspace_id
     WHERE c.id = ? AND c.workspace_id = ?
     GROUP BY c.id
     LIMIT 1`,
    [campaignId, workspaceId]
  );

  const row = rows[0];
  if (!row) {
    throw new AppError('Campaign not found', 404, 'CAMPAIGN_NOT_FOUND');
  }

  return mapCampaignRowToDto(row);
}

export async function updateCampaign(
  workspaceId: number,
  campaignId: number,
  input: UpdateCampaignInput
): Promise<CampaignDto> {
  const [existingRows] = await pool.query<ExistingDatesRow[]>(
    'SELECT id, starts_at, ends_at FROM campaigns WHERE id = ? AND workspace_id = ? LIMIT 1',
    [campaignId, workspaceId]
  );

  const existing = existingRows[0];
  if (!existing) {
    throw new AppError('Campaign not found', 404, 'CAMPAIGN_NOT_FOUND');
  }

  const effectiveStartsAt =
    input.startsAt !== undefined
      ? input.startsAt !== null
        ? new Date(input.startsAt)
        : null
      : existing.starts_at
        ? new Date(existing.starts_at)
        : null;

  const effectiveEndsAt =
    input.endsAt !== undefined
      ? input.endsAt !== null
        ? new Date(input.endsAt)
        : null
      : existing.ends_at
        ? new Date(existing.ends_at)
        : null;

  if (
    effectiveStartsAt &&
    effectiveEndsAt &&
    effectiveEndsAt.getTime() < effectiveStartsAt.getTime()
  ) {
    throw new AppError(
      'endsAt cannot be earlier than startsAt',
      400,
      'INVALID_DATE_RANGE'
    );
  }

  const updates: string[] = [];
  const params: unknown[] = [];

  if (input.name !== undefined) {
    updates.push('name = ?');
    params.push(input.name);
  }
  if (input.description !== undefined) {
    updates.push('description = ?');
    params.push(input.description);
  }
  if (input.utmSource !== undefined) {
    updates.push('utm_source = ?');
    params.push(input.utmSource);
  }
  if (input.utmMedium !== undefined) {
    updates.push('utm_medium = ?');
    params.push(input.utmMedium);
  }
  if (input.utmCampaign !== undefined) {
    updates.push('utm_campaign = ?');
    params.push(input.utmCampaign);
  }
  if (input.startsAt !== undefined) {
    updates.push('starts_at = ?');
    params.push(effectiveStartsAt);
  }
  if (input.endsAt !== undefined) {
    updates.push('ends_at = ?');
    params.push(effectiveEndsAt);
  }

  if (updates.length === 0) {
    throw new AppError('No fields provided to update', 400, 'EMPTY_UPDATE');
  }

  params.push(campaignId, workspaceId);

  try {
    await pool.query<ResultSetHeader>(
      `UPDATE campaigns
       SET ${updates.join(', ')}
       WHERE id = ? AND workspace_id = ?`,
      params
    );

    return await getCampaignById(workspaceId, campaignId);
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      throw new AppError(
        'A campaign with this name already exists in the workspace',
        409,
        'CAMPAIGN_NAME_EXISTS'
      );
    }
    throw error;
  }
}

export async function deleteCampaign(
  workspaceId: number,
  campaignId: number
): Promise<{ id: number; deleted: true }> {
  const [result] = await pool.query<ResultSetHeader>(
    'DELETE FROM campaigns WHERE id = ? AND workspace_id = ?',
    [campaignId, workspaceId]
  );

  if (result.affectedRows === 0) {
    throw new AppError('Campaign not found', 404, 'CAMPAIGN_NOT_FOUND');
  }

  return { id: campaignId, deleted: true };
}
