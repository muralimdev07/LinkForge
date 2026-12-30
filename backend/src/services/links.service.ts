import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/database.js';
import { appBaseUrl } from '../config/env.js';
import { assertCampaignInWorkspace } from './campaigns.service.js';
import type {
  ClickMetadata,
  CreateLinkInput,
  LinkDto,
  PaginatedLinksData,
  UpdateLinkInput,
} from '../types/links.types.js';
import { AppError } from '../utils/appError.js';
import {
  detectDeviceType,
  generateShortCode,
  hashClientIp,
} from '../utils/shortCode.js';

const MAX_SHORT_CODE_ATTEMPTS = 5;

interface LinkRow extends RowDataPacket {
  id: number;
  workspace_id: number;
  campaign_id: number | null;
  created_by: number;
  short_code: string;
  original_url: string;
  title: string | null;
  is_active: number;
  expires_at: Date | null;
  click_count: number;
  bot_click_count: number;
  created_at: Date;
  updated_at: Date;
}

interface CountRow extends RowDataPacket {
  total: number;
}

interface RedirectLinkRow extends RowDataPacket {
  id: number;
  workspace_id: number;
  short_code: string;
  original_url: string;
  is_active: number;
  expires_at: Date | null;
}

function mapLinkRowToDto(row: LinkRow, baseUrl = appBaseUrl): LinkDto {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');
  return {
    id: Number(row.id),
    workspaceId: Number(row.workspace_id),
    campaignId: row.campaign_id !== null ? Number(row.campaign_id) : null,
    createdBy: Number(row.created_by),
    shortCode: row.short_code,
    shortUrl: `${normalizedBaseUrl}/${row.short_code}`,
    originalUrl: row.original_url,
    title: row.title,
    isActive: Boolean(row.is_active),
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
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

export async function createLink(
  workspaceId: number,
  userId: number,
  input: CreateLinkInput,
  baseUrl?: string
): Promise<LinkDto> {
  if (input.campaignId !== undefined && input.campaignId !== null) {
    await assertCampaignInWorkspace(workspaceId, input.campaignId);
  }

  const expiresAtDate =
    input.expiresAt !== undefined && input.expiresAt !== null
      ? new Date(input.expiresAt)
      : null;

  for (let attempt = 1; attempt <= MAX_SHORT_CODE_ATTEMPTS; attempt += 1) {
    const shortCode = generateShortCode();

    const [existing] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM links WHERE short_code = ? LIMIT 1',
      [shortCode]
    );

    if (existing.length > 0) {
      continue;
    }

    try {
      const [result] = await pool.query<ResultSetHeader>(
        `INSERT INTO links (
          workspace_id,
          campaign_id,
          created_by,
          short_code,
          original_url,
          title,
          is_active,
          expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          workspaceId,
          input.campaignId ?? null,
          userId,
          shortCode,
          input.originalUrl,
          input.title ?? null,
          expiresAtDate,
        ]
      );

      return await getLinkById(workspaceId, Number(result.insertId), baseUrl);
    } catch (error) {
      if (isDuplicateEntryError(error) && attempt < MAX_SHORT_CODE_ATTEMPTS) {
        continue;
      }
      throw error;
    }
  }

  throw new AppError(
    'Unable to generate a unique short code after multiple attempts',
    500,
    'SHORT_CODE_GENERATION_FAILED'
  );
}

export async function listLinks(
  workspaceId: number,
  page: number,
  limit: number,
  baseUrl?: string,
  campaignId?: number
): Promise<PaginatedLinksData> {
  const offset = (page - 1) * limit;

  const countWhereParts = ['workspace_id = ?'];
  const listWhereParts = ['l.workspace_id = ?'];
  const filterParams: unknown[] = [workspaceId];

  if (campaignId !== undefined) {
    countWhereParts.push('campaign_id = ?');
    listWhereParts.push('l.campaign_id = ?');
    filterParams.push(campaignId);
  }

  const [countRows] = await pool.query<CountRow[]>(
    `SELECT COUNT(*) AS total FROM links WHERE ${countWhereParts.join(' AND ')}`,
    filterParams
  );
  const totalItems = Number(countRows[0]?.total ?? 0);

  const [rows] = await pool.query<LinkRow[]>(
    `SELECT
       l.id,
       l.workspace_id,
       l.campaign_id,
       l.created_by,
       l.short_code,
       l.original_url,
       l.title,
       l.is_active,
       l.expires_at,
       l.created_at,
       l.updated_at,
       COUNT(CASE WHEN c.id IS NOT NULL AND (c.device_type IS NULL OR c.device_type <> 'bot') THEN c.id END) AS click_count,
       COUNT(CASE WHEN c.device_type = 'bot' THEN c.id END) AS bot_click_count
     FROM links l
     LEFT JOIN clicks c
       ON c.link_id = l.id AND c.workspace_id = l.workspace_id
     WHERE ${listWhereParts.join(' AND ')}
     GROUP BY l.id
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT ? OFFSET ?`,
    [...filterParams, limit, offset]
  );

  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

  return {
    items: rows.map((row) => mapLinkRowToDto(row, baseUrl)),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
    },
  };
}

export async function getLinkById(
  workspaceId: number,
  linkId: number,
  baseUrl?: string
): Promise<LinkDto> {
  const [rows] = await pool.query<LinkRow[]>(
    `SELECT
       l.id,
       l.workspace_id,
       l.campaign_id,
       l.created_by,
       l.short_code,
       l.original_url,
       l.title,
       l.is_active,
       l.expires_at,
       l.created_at,
       l.updated_at,
       COUNT(CASE WHEN c.id IS NOT NULL AND (c.device_type IS NULL OR c.device_type <> 'bot') THEN c.id END) AS click_count,
       COUNT(CASE WHEN c.device_type = 'bot' THEN c.id END) AS bot_click_count
     FROM links l
     LEFT JOIN clicks c
       ON c.link_id = l.id AND c.workspace_id = l.workspace_id
     WHERE l.id = ? AND l.workspace_id = ?
     GROUP BY l.id
     LIMIT 1`,
    [linkId, workspaceId]
  );

  const row = rows[0];
  if (!row) {
    throw new AppError('Link not found', 404, 'LINK_NOT_FOUND');
  }

  return mapLinkRowToDto(row, baseUrl);
}

export async function updateLink(
  workspaceId: number,
  linkId: number,
  input: UpdateLinkInput,
  baseUrl?: string
): Promise<LinkDto> {
  if (input.campaignId !== undefined && input.campaignId !== null) {
    await assertCampaignInWorkspace(workspaceId, input.campaignId);
  }

  const updates: string[] = [];
  const params: unknown[] = [];

  if (input.originalUrl !== undefined) {
    updates.push('original_url = ?');
    params.push(input.originalUrl);
  }

  if (input.title !== undefined) {
    updates.push('title = ?');
    params.push(input.title);
  }

  if (input.campaignId !== undefined) {
    updates.push('campaign_id = ?');
    params.push(input.campaignId);
  }

  if (updates.length === 0) {
    throw new AppError('No fields provided to update', 400, 'EMPTY_UPDATE');
  }

  params.push(linkId, workspaceId);

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE links
     SET ${updates.join(', ')}
     WHERE id = ? AND workspace_id = ?`,
    params
  );

  if (result.affectedRows === 0) {
    throw new AppError('Link not found', 404, 'LINK_NOT_FOUND');
  }

  return getLinkById(workspaceId, linkId, baseUrl);
}

export async function deleteLink(
  workspaceId: number,
  linkId: number
): Promise<{ id: number; deleted: true }> {
  const [result] = await pool.query<ResultSetHeader>(
    'DELETE FROM links WHERE id = ? AND workspace_id = ?',
    [linkId, workspaceId]
  );

  if (result.affectedRows === 0) {
    throw new AppError('Link not found', 404, 'LINK_NOT_FOUND');
  }

  return { id: linkId, deleted: true };
}

export async function resolveAndRecordClick(
  shortCode: string,
  metadata: ClickMetadata,
  recordClick = true
): Promise<string> {
  const [rows] = await pool.query<RedirectLinkRow[]>(
    `SELECT id, workspace_id, short_code, original_url, is_active, expires_at
     FROM links
     WHERE short_code = ?
     LIMIT 1`,
    [shortCode]
  );

  const link = rows[0];
  if (!link || !link.is_active) {
    throw new AppError('Short link not found', 404, 'LINK_NOT_FOUND');
  }

  if (link.expires_at !== null && new Date(link.expires_at).getTime() <= Date.now()) {
    throw new AppError('Short link has expired', 410, 'LINK_EXPIRED');
  }

  if (!recordClick) {
    return link.original_url;
  }

  const ipHash = hashClientIp(metadata.ipAddress);
  const userAgent = metadata.userAgent ? metadata.userAgent.slice(0, 512) : null;
  const referrer = metadata.referrer ? metadata.referrer.slice(0, 1024) : null;
  const deviceType = detectDeviceType(metadata.userAgent);

  await pool.query(
    `INSERT INTO clicks (
      workspace_id,
      link_id,
      ip_hash,
      user_agent,
      referrer,
      device_type
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    [link.workspace_id, link.id, ipHash, userAgent, referrer, deviceType]
  );

  return link.original_url;
}
