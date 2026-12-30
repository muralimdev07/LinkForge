import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/database.js';
import { appBaseUrl } from '../config/env.js';
import type {
  AnalyticsDateRange,
  AnalyticsOverviewDto,
  AnalyticsQueryInput,
  AnalyticsTrendsQueryInput,
  CampaignPerformanceDto,
  ClickTrendPointDto,
  ClickTrendsDto,
  TopLinkDto,
  TrendGranularity,
} from '../types/analytics.types.js';
import { parseEndDate, parseStartDate } from '../utils/analytics.schema.js';

interface LinkOverviewRow extends RowDataPacket {
  total_links: number;
  active_links: number;
}

interface CampaignCountRow extends RowDataPacket {
  total_campaigns: number;
}

interface ClickOverviewRow extends RowDataPacket {
  total_clicks: number;
  clicks_in_range: number;
  bot_clicks_in_range: number;
}

interface TrendRow extends RowDataPacket {
  period: string;
  clicks: number;
  bot_clicks: number;
}

interface TopLinkRow extends RowDataPacket {
  id: number;
  short_code: string;
  original_url: string;
  title: string | null;
  is_active: number;
  total_clicks: number;
  bot_clicks: number;
}

interface CampaignPerfRow extends RowDataPacket {
  id: number;
  name: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  link_count: number;
  total_clicks: number;
  bot_clicks: number;
}

interface ResolvedDateBounds {
  range: AnalyticsDateRange;
  fromDate: Date | null;
  toDate: Date;
}

function resolveDateBounds(query: AnalyticsQueryInput): ResolvedDateBounds {
  const now = new Date();
  const endOfTodayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
  );

  if (query.from || query.to) {
    const toDate = query.to ? parseEndDate(query.to) : endOfTodayUtc;
    const fromDate = query.from
      ? parseStartDate(query.from)
      : new Date(
          Date.UTC(
            toDate.getUTCFullYear(),
            toDate.getUTCMonth(),
            toDate.getUTCDate() - 29,
            0,
            0,
            0,
            0
          )
        );

    return {
      range: {
        preset: 'custom',
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
      },
      fromDate,
      toDate,
    };
  }

  if (query.preset === 'all') {
    return {
      range: {
        preset: 'all',
        from: new Date(0).toISOString(),
        to: endOfTodayUtc.toISOString(),
      },
      fromDate: null,
      toDate: endOfTodayUtc,
    };
  }

  const days = query.preset === '7d' ? 7 : query.preset === '90d' ? 90 : 30;
  const fromDate = new Date(
    Date.UTC(
      endOfTodayUtc.getUTCFullYear(),
      endOfTodayUtc.getUTCMonth(),
      endOfTodayUtc.getUTCDate() - (days - 1),
      0,
      0,
      0,
      0
    )
  );

  return {
    range: {
      preset: query.preset,
      from: fromDate.toISOString(),
      to: endOfTodayUtc.toISOString(),
    },
    fromDate,
    toDate: endOfTodayUtc,
  };
}

function fillMissingDailyBuckets(
  rows: TrendRow[],
  fromDate: Date,
  toDate: Date
): ClickTrendPointDto[] {
  const byDay = new Map<string, { clicks: number; botClicks: number }>();
  for (const row of rows) {
    byDay.set(row.period, {
      clicks: Number(row.clicks ?? 0),
      botClicks: Number(row.bot_clicks ?? 0),
    });
  }

  const result: ClickTrendPointDto[] = [];
  const cursor = new Date(
    Date.UTC(
      fromDate.getUTCFullYear(),
      fromDate.getUTCMonth(),
      fromDate.getUTCDate()
    )
  );
  const lastDay = new Date(
    Date.UTC(toDate.getUTCFullYear(), toDate.getUTCMonth(), toDate.getUTCDate())
  );

  while (cursor.getTime() <= lastDay.getTime()) {
    const key = cursor.toISOString().slice(0, 10);
    const existing = byDay.get(key);
    result.push({
      period: key,
      clicks: existing?.clicks ?? 0,
      botClicks: existing?.botClicks ?? 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return result;
}

async function queryTrendBuckets(
  workspaceId: number,
  granularity: TrendGranularity,
  fromDate: Date | null,
  toDate: Date
): Promise<ClickTrendPointDto[]> {
  let bucketExpr: string;
  if (granularity === 'weekly') {
    bucketExpr =
      "DATE_FORMAT(DATE_SUB(DATE(clicked_at), INTERVAL WEEKDAY(clicked_at) DAY), '%Y-%m-%d')";
  } else if (granularity === 'monthly') {
    bucketExpr = "DATE_FORMAT(clicked_at, '%Y-%m')";
  } else {
    bucketExpr = "DATE_FORMAT(clicked_at, '%Y-%m-%d')";
  }

  const whereParts = ['workspace_id = ?', 'clicked_at <= ?'];
  const params: unknown[] = [workspaceId, toDate];
  if (fromDate !== null) {
    whereParts.push('clicked_at >= ?');
    params.push(fromDate);
  }

  const [rows] = await pool.query<TrendRow[]>(
    `SELECT
       ${bucketExpr} AS period,
       COUNT(CASE WHEN device_type IS NULL OR device_type <> 'bot' THEN id END) AS clicks,
       COUNT(CASE WHEN device_type = 'bot' THEN id END) AS bot_clicks
     FROM clicks
     WHERE ${whereParts.join(' AND ')}
     GROUP BY period
     ORDER BY period ASC`,
    params
  );

  if (granularity === 'daily' && fromDate !== null) {
    return fillMissingDailyBuckets(rows, fromDate, toDate);
  }

  return rows.map((row) => ({
    period: row.period,
    clicks: Number(row.clicks ?? 0),
    botClicks: Number(row.bot_clicks ?? 0),
  }));
}

export async function getWorkspaceOverview(
  workspaceId: number,
  query: AnalyticsQueryInput
): Promise<AnalyticsOverviewDto> {
  const { range, fromDate, toDate } = resolveDateBounds(query);
  const effectiveFrom = fromDate ?? new Date(0);

  const [[linkRows], [campaignRows], [clickRows]] = await Promise.all([
    pool.query<LinkOverviewRow[]>(
      `SELECT
         COUNT(*) AS total_links,
         COALESCE(SUM(CASE WHEN is_active = 1 AND (expires_at IS NULL OR expires_at > NOW()) THEN 1 ELSE 0 END), 0) AS active_links
       FROM links
       WHERE workspace_id = ?`,
      [workspaceId]
    ),
    pool.query<CampaignCountRow[]>(
      `SELECT COUNT(*) AS total_campaigns
       FROM campaigns
       WHERE workspace_id = ?`,
      [workspaceId]
    ),
    pool.query<ClickOverviewRow[]>(
      `SELECT
         COUNT(CASE WHEN device_type IS NULL OR device_type <> 'bot' THEN id END) AS total_clicks,
         COUNT(CASE WHEN clicked_at >= ? AND clicked_at <= ? AND (device_type IS NULL OR device_type <> 'bot') THEN id END) AS clicks_in_range,
         COUNT(CASE WHEN clicked_at >= ? AND clicked_at <= ? AND device_type = 'bot' THEN id END) AS bot_clicks_in_range
       FROM clicks
       WHERE workspace_id = ?`,
      [effectiveFrom, toDate, effectiveFrom, toDate, workspaceId]
    ),
  ]);

  return {
    totalLinks: Number(linkRows[0]?.total_links ?? 0),
    activeLinks: Number(linkRows[0]?.active_links ?? 0),
    totalClicks: Number(clickRows[0]?.total_clicks ?? 0),
    clicksInRange: Number(clickRows[0]?.clicks_in_range ?? 0),
    botClicksInRange: Number(clickRows[0]?.bot_clicks_in_range ?? 0),
    totalCampaigns: Number(campaignRows[0]?.total_campaigns ?? 0),
    range,
  };
}

export async function getWorkspaceClickTrends(
  workspaceId: number,
  query: AnalyticsTrendsQueryInput
): Promise<ClickTrendsDto> {
  const { range, fromDate, toDate } = resolveDateBounds(query);

  const [daily, weeklySummary, monthlySummary] = await Promise.all([
    query.granularity === 'daily'
      ? queryTrendBuckets(workspaceId, 'daily', fromDate, toDate)
      : Promise.resolve<ClickTrendPointDto[]>([]),
    queryTrendBuckets(workspaceId, 'weekly', fromDate, toDate),
    queryTrendBuckets(workspaceId, 'monthly', fromDate, toDate),
  ]);

  const series =
    query.granularity === 'weekly'
      ? weeklySummary
      : query.granularity === 'monthly'
        ? monthlySummary
        : daily;

  return {
    granularity: query.granularity,
    range,
    series,
    weeklySummary,
    monthlySummary,
  };
}

export async function getTopPerformingLinks(
  workspaceId: number,
  query: AnalyticsQueryInput,
  limit: number
): Promise<{ range: AnalyticsDateRange; items: TopLinkDto[] }> {
  const { range, fromDate, toDate } = resolveDateBounds(query);
  const joinRangeSql =
    fromDate !== null
      ? 'AND c.clicked_at >= ? AND c.clicked_at <= ?'
      : 'AND c.clicked_at <= ?';
  const params: unknown[] =
    fromDate !== null
      ? [fromDate, toDate, workspaceId, limit]
      : [toDate, workspaceId, limit];

  const [rows] = await pool.query<TopLinkRow[]>(
    `SELECT
       l.id,
       l.short_code,
       l.original_url,
       l.title,
       l.is_active,
       COUNT(CASE WHEN c.id IS NOT NULL AND (c.device_type IS NULL OR c.device_type <> 'bot') THEN c.id END) AS total_clicks,
       COUNT(CASE WHEN c.device_type = 'bot' THEN c.id END) AS bot_clicks
     FROM links l
     LEFT JOIN clicks c
       ON c.link_id = l.id
      AND c.workspace_id = l.workspace_id
      ${joinRangeSql}
     WHERE l.workspace_id = ?
     GROUP BY l.id
     ORDER BY total_clicks DESC, l.created_at DESC, l.id DESC
     LIMIT ?`,
    params
  );

  const normalizedBaseUrl = appBaseUrl.replace(/\/+$/, '');

  return {
    range,
    items: rows.map((row) => ({
      id: Number(row.id),
      shortCode: row.short_code,
      shortUrl: `${normalizedBaseUrl}/${row.short_code}`,
      originalUrl: row.original_url,
      title: row.title,
      isActive: Boolean(row.is_active),
      totalClicks: Number(row.total_clicks ?? 0),
      botClicks: Number(row.bot_clicks ?? 0),
    })),
  };
}

export async function getCampaignPerformance(
  workspaceId: number,
  query: AnalyticsQueryInput,
  limit: number
): Promise<{ range: AnalyticsDateRange; items: CampaignPerformanceDto[] }> {
  const { range, fromDate, toDate } = resolveDateBounds(query);
  const joinRangeSql =
    fromDate !== null
      ? 'AND cl.clicked_at >= ? AND cl.clicked_at <= ?'
      : 'AND cl.clicked_at <= ?';
  const params: unknown[] =
    fromDate !== null
      ? [fromDate, toDate, workspaceId, limit]
      : [toDate, workspaceId, limit];

  const [rows] = await pool.query<CampaignPerfRow[]>(
    `SELECT
       c.id,
       c.name,
       c.utm_source,
       c.utm_medium,
       c.utm_campaign,
       COUNT(DISTINCT l.id) AS link_count,
       COUNT(CASE WHEN cl.id IS NOT NULL AND (cl.device_type IS NULL OR cl.device_type <> 'bot') THEN cl.id END) AS total_clicks,
       COUNT(CASE WHEN cl.device_type = 'bot' THEN cl.id END) AS bot_clicks
     FROM campaigns c
     LEFT JOIN links l
       ON l.campaign_id = c.id
      AND l.workspace_id = c.workspace_id
     LEFT JOIN clicks cl
       ON cl.link_id = l.id
      AND cl.workspace_id = l.workspace_id
      ${joinRangeSql}
     WHERE c.workspace_id = ?
     GROUP BY c.id
     ORDER BY total_clicks DESC, link_count DESC, c.created_at DESC, c.id DESC
     LIMIT ?`,
    params
  );

  return {
    range,
    items: rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      utmSource: row.utm_source,
      utmMedium: row.utm_medium,
      utmCampaign: row.utm_campaign,
      linkCount: Number(row.link_count ?? 0),
      totalClicks: Number(row.total_clicks ?? 0),
      botClicks: Number(row.bot_clicks ?? 0),
    })),
  };
}
