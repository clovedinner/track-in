import { Prisma, type CampaignStatus } from "@/generated/prisma/client";

import { prisma } from "@/lib/database/prisma";
import { parseDateInTimezone } from "@/lib/timezone";
import { getCampaignDailyMetrics, getOverviewMetrics, type DashboardFilters, type DailyMetric, type OverviewMetrics } from "@/lib/metrics/queries";
import { getCustomConversionCounts, includedCustomConversionColumns, type CustomConversionColumn } from "@/lib/admin/custom-conversion-metrics";
import type { CampaignSetupInput } from "@/lib/setup/campaign-setup";

export type CampaignListSort = "name" | "createdAt" | "clicks" | "conversions";

export type CampaignListFilters = {
  ownerId?: string;
  search?: string;
  status?: CampaignStatus;
  sort?: CampaignListSort;
  direction?: "asc" | "desc";
  from?: Date;
  to?: Date;
};

export type CampaignListRow = {
  id: string;
  slug: string;
  name: string;
  status: CampaignStatus;
  trackingMode: string;
  destinationUrl: string;
  trafficSourceId: string | null;
  offerId: string | null;
  defaultCurrency: string;
  allowedTrackingParameters: Prisma.JsonValue;
  trafficSourceName: string | null;
  createdAt: Date;
  clicks: number;
  conversions: number;
  revenueMinor: number;
  registrations: number;
  ftds: number;
  customConversionCounts: Record<string, number>;
};

export type CampaignDetail = {
  campaign: {
    id: string;
    slug: string;
    name: string;
    status: CampaignStatus;
    destinationUrl: string;
    defaultCurrency: string;
    trafficSourceName: string | null;
  };
  setupCampaign?: CampaignSetupInput;
  metrics: OverviewMetrics;
  dailyMetrics: DailyMetric[];
  recentClicks: Array<{
    clickId: string;
    clickedAt: Date;
    destinationUrl: string;
    trackingTokens: Prisma.JsonValue;
  }>;
  visitPagination: {
    page: number;
    pageSize: number;
    total: number;
    pageCount: number;
  };
  recentConversions: Array<{
    id: string;
    eventType: string;
    eventId: string;
    occurredAt: Date;
    receivedAt: Date;
    valueMinor: bigint;
    currency: string;
    outboundPostbacks: Array<{ status: string; lastError: string | null }>;
  }>;
  deliveryFailures: Array<{
    id: string;
    status: string;
    attemptCount: number;
    lastError: string | null;
    updatedAt: Date;
    conversion: { eventType: string; eventId: string };
  }>;
};

const allowedStatuses = new Set<CampaignStatus>(["active", "paused", "archived"]);
const allowedSorts = new Set<CampaignListSort>(["name", "createdAt", "clicks", "conversions"]);

export function parseCampaignListFilters(params: URLSearchParams): CampaignListFilters {
  const status = params.get("status");
  const sort = params.get("sort");
  const direction = params.get("direction");

  return {
    search: params.get("q")?.trim().slice(0, 100) || undefined,
    status: status && allowedStatuses.has(status as CampaignStatus) ? status as CampaignStatus : undefined,
    sort: sort && allowedSorts.has(sort as CampaignListSort) ? sort as CampaignListSort : "createdAt",
    direction: direction === "asc" ? "asc" : "desc",
  };
}

function bigintToNumber(value: bigint): number {
  const numberValue = Number(value);
  if (!Number.isSafeInteger(numberValue)) throw new Error("Campaign revenue exceeds the dashboard numeric range.");
  return numberValue;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function escapeLikePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function parseConversionPostbacks(value: unknown): Array<{ status: string; lastError: string | null }> {
  if (!Array.isArray(value)) return [];
  const rows: Array<{ status: string; lastError: string | null }> = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.status !== "string") continue;
    rows.push({
      status: record.status,
      lastError: typeof record.lastError === "string" ? record.lastError : null,
    });
  }
  return rows;
}

export async function getCampaignList(filters: CampaignListFilters = {}): Promise<CampaignListRow[]> {
  return (await getCampaignListView(filters)).rows;
}

export async function getCampaignListView(filters: CampaignListFilters) {
  type CampaignSqlRow = {
    id: string;
    slug: string;
    name: string;
    status: string;
    trackingMode: string;
    destinationUrl: string;
    trafficSourceId: string | null;
    offerId: string | null;
    defaultCurrency: string;
    allowedTrackingParameters: Prisma.JsonValue;
    createdAt: Date | string;
    trafficSourceName: string | null;
  };
  type CampaignActivityRow = { campaignId: string; eventType: string | null; count: bigint; revenueMinor: string };

  const buildCampaignWhereSql = (): Prisma.Sql => {
    const conditions: Prisma.Sql[] = [];
    if (filters.ownerId) conditions.push(Prisma.sql`c.owner_id = ${filters.ownerId}::uuid`);
    if (filters.status) conditions.push(Prisma.sql`c.status = ${filters.status}::campaign_status`);
    if (filters.search) {
      const pattern = escapeLikePattern(filters.search);
      conditions.push(Prisma.sql`(c.name ILIKE ${pattern} ESCAPE '\\' OR c.slug ILIKE ${pattern} ESCAPE '\\')`);
    }
    return conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
  };

  const orderBySql = filters.sort === "name"
    ? (filters.direction === "asc" ? Prisma.sql`c.name ASC` : Prisma.sql`c.name DESC`)
    : (filters.direction === "asc" ? Prisma.sql`c.created_at ASC` : Prisma.sql`c.created_at DESC`);

  const clickDateConditions: Prisma.Sql[] = [];
  if (filters.from) clickDateConditions.push(Prisma.sql`clicks.clicked_at >= ${filters.from}`);
  if (filters.to) clickDateConditions.push(Prisma.sql`clicks.clicked_at < ${filters.to}`);
  const clickDateWhereSql = clickDateConditions.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(clickDateConditions, " AND ")}`
    : Prisma.empty;

  const conversionDateConditions: Prisma.Sql[] = [];
  if (filters.from) conversionDateConditions.push(Prisma.sql`conversions.occurred_at >= ${filters.from}`);
  if (filters.to) conversionDateConditions.push(Prisma.sql`conversions.occurred_at < ${filters.to}`);
  const conversionDateWhereSql = conversionDateConditions.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(conversionDateConditions, " AND ")}`
    : Prisma.empty;

  const [campaignRows, customConversions, activity] = await Promise.all([
    prisma.$queryRaw<CampaignSqlRow[]>`
      SELECT c.id,
             c.slug,
             c.name,
             c.status::text AS status,
             c.tracking_mode::text AS "trackingMode",
             c.destination_url AS "destinationUrl",
             c.traffic_source_id AS "trafficSourceId",
             c.offer_id AS "offerId",
             c.default_currency AS "defaultCurrency",
             c.allowed_tracking_parameters AS "allowedTrackingParameters",
             c.created_at AS "createdAt",
             ts.name AS "trafficSourceName"
      FROM campaigns c
      LEFT JOIN traffic_sources ts ON ts.id = c.traffic_source_id
      ${buildCampaignWhereSql()}
      ORDER BY ${orderBySql}
    `,
    filters.ownerId
      ? prisma.customConversion.findMany({ where: { ownerId: filters.ownerId, includeInConversions: true }, select: { id: true, name: true, eventValues: true, includeInConversions: true } })
      : Promise.resolve([] as CustomConversionColumn[]),
    prisma.$queryRaw<CampaignActivityRow[]>`
      WITH target_campaigns AS (
        SELECT c.id
        FROM campaigns c
        ${buildCampaignWhereSql()}
      )
      SELECT clicks.campaign_id AS "campaignId",
             NULL::text AS "eventType",
             COUNT(*) AS count,
             '0'::text AS "revenueMinor"
      FROM target_campaigns tc
      JOIN clicks ON clicks.campaign_id = tc.id
      ${clickDateWhereSql}
      GROUP BY clicks.campaign_id
      UNION ALL
      SELECT clicks.campaign_id AS "campaignId",
             conversions.event_type AS "eventType",
             COUNT(*) AS count,
             COALESCE(SUM(conversions.value_minor), 0)::text AS "revenueMinor"
      FROM target_campaigns tc
      JOIN clicks ON clicks.campaign_id = tc.id
      JOIN conversions ON conversions.click_record_id = clicks.id
      ${conversionDateWhereSql}
      GROUP BY clicks.campaign_id, conversions.event_type
    `,
  ]);

  if (campaignRows.length === 0) return { rows: [], customConversions };

  type CampaignConversionTotal = { eventType: string; count: number; revenueMinor: string };
  const clicksByCampaign = new Map<string, number>();
  const totalsByCampaign = new Map<string, CampaignConversionTotal[]>();
  for (const row of activity) {
    if (row.eventType === null) {
      clicksByCampaign.set(row.campaignId, bigintToNumber(row.count));
      continue;
    }
    const entry: CampaignConversionTotal = {
      eventType: row.eventType,
      count: bigintToNumber(row.count),
      revenueMinor: row.revenueMinor,
    };
    const campaignTotals = totalsByCampaign.get(row.campaignId);
    if (campaignTotals) campaignTotals.push(entry);
    else totalsByCampaign.set(row.campaignId, [entry]);
  }
  const columns = includedCustomConversionColumns(customConversions);

  const rows = campaignRows.map((campaign) => {
    const conversions = totalsByCampaign.get(campaign.id) ?? [];
    return {
      id: campaign.id,
      slug: campaign.slug,
      name: campaign.name,
      status: campaign.status as CampaignStatus,
      trackingMode: campaign.trackingMode,
      destinationUrl: campaign.destinationUrl,
      trafficSourceId: campaign.trafficSourceId,
      offerId: campaign.offerId,
      defaultCurrency: campaign.defaultCurrency,
      allowedTrackingParameters: campaign.allowedTrackingParameters,
      trafficSourceName: campaign.trafficSourceName ?? null,
      createdAt: toDate(campaign.createdAt),
      clicks: clicksByCampaign.get(campaign.id) ?? 0,
      conversions: conversions.reduce((total, conversion) => total + conversion.count, 0),
      revenueMinor: bigintToNumber(conversions.reduce((total, conversion) => total + BigInt(conversion.revenueMinor), BigInt(0))),
      registrations: conversions.reduce((total, conversion) => total + (conversion.eventType.toLowerCase() === "registration" ? conversion.count : 0), 0),
      ftds: conversions.reduce((total, conversion) => total + (["ftd", "first_deposit", "first-deposit"].includes(conversion.eventType.toLowerCase()) ? conversion.count : 0), 0),
      customConversionCounts: getCustomConversionCounts(conversions, columns),
    } satisfies CampaignListRow;
  });

  if (filters.sort === "clicks" || filters.sort === "conversions") {
    const multiplier = filters.direction === "asc" ? 1 : -1;
    const field = filters.sort;
    rows.sort((left, right) => (left[field] - right[field]) * multiplier);
  }
  return { rows, customConversions };
}

function detailDateFilters(params: URLSearchParams, timezone: string): DashboardFilters {
  const fromValue = params.get("from");
  const toValue = params.get("to");
  return {
    from: parseDateInTimezone(fromValue ?? undefined, timezone),
    to: parseDateInTimezone(toValue ?? undefined, timezone, true),
    eventType: params.get("eventType")?.trim().slice(0, 100) || undefined,
    timezone,
  };
}

export function campaignDetailFilters(params: URLSearchParams, timezone: string): DashboardFilters {
  return detailDateFilters(params, timezone);
}

export async function getCampaignDetail(
  campaignId: string,
  filters: DashboardFilters = {},
  options: { visitsPage?: number; visitsPageSize?: number; includeSetup?: boolean } = {},
): Promise<CampaignDetail | null> {
  type CampaignDetailRow = {
    id: string;
    slug: string;
    name: string;
    status: string;
    trackingMode: string;
    destinationUrl: string;
    offerId: string | null;
    defaultCurrency: string;
    allowedTrackingParameters: Prisma.JsonValue;
    trafficSourceName: string | null;
    trafficSourceType: string | null;
    trafficSourceEnabled: boolean | null;
    trafficSourceConfiguration: Prisma.JsonValue | null;
  };
  type RecentConversionRow = {
    id: string;
    eventType: string;
    eventId: string;
    occurredAt: Date | string;
    receivedAt: Date | string;
    valueMinor: string;
    currency: string;
    outboundPostbacks: unknown;
  };
  type DeliveryFailureRow = {
    id: string;
    status: string;
    attemptCount: number | bigint;
    lastError: string | null;
    updatedAt: Date | string;
    conversionEventType: string;
    conversionEventId: string;
  };

  const campaignConditions: Prisma.Sql[] = [Prisma.sql`c.id = ${campaignId}::uuid`];
  if (filters.ownerId) campaignConditions.push(Prisma.sql`c.owner_id = ${filters.ownerId}::uuid`);

  const campaignRows = await prisma.$queryRaw<CampaignDetailRow[]>`
    SELECT c.id,
           c.slug,
           c.name,
           c.status::text AS status,
           c.tracking_mode::text AS "trackingMode",
           c.destination_url AS "destinationUrl",
           c.offer_id AS "offerId",
           c.default_currency AS "defaultCurrency",
           c.allowed_tracking_parameters AS "allowedTrackingParameters",
           ts.name AS "trafficSourceName",
           ts.type AS "trafficSourceType",
           ts.enabled AS "trafficSourceEnabled",
           ts.configuration AS "trafficSourceConfiguration"
    FROM campaigns c
    LEFT JOIN traffic_sources ts ON ts.id = c.traffic_source_id
    WHERE ${Prisma.join(campaignConditions, " AND ")}
    LIMIT 1
  `;
  const campaign = campaignRows[0];
  if (!campaign) return null;

  const pageSize = Math.min(100, Math.max(1, Math.floor(options.visitsPageSize ?? 25)));
  const requestedPage = Math.max(1, Math.floor(options.visitsPage ?? 1));
  const clickWhere: Prisma.ClickWhereInput = {
    campaignId,
    ...(filters.trafficSourceId ? { trafficSourceId: filters.trafficSourceId } : {}),
    clickedAt: filters.from || filters.to ? { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lt: filters.to } : {}) } : undefined,
  };

  const recentConversionConditions: Prisma.Sql[] = [Prisma.sql`cl.campaign_id = ${campaignId}::uuid`];
  if (filters.eventType) recentConversionConditions.push(Prisma.sql`conv.event_type = ${filters.eventType}`);
  if (filters.from) recentConversionConditions.push(Prisma.sql`conv.occurred_at >= ${filters.from}`);
  if (filters.to) recentConversionConditions.push(Prisma.sql`conv.occurred_at < ${filters.to}`);

  const scopedFilters: DashboardFilters = {
    ...filters,
    campaignId,
    campaignIds: [campaignId],
  };

  const [metrics, dailyMetrics, initialRecentClicks, rawRecentConversions, rawDeliveryFailures] = await Promise.all([
    getOverviewMetrics(scopedFilters),
    getCampaignDailyMetrics(campaignId, filters),
    prisma.click.findMany({
      where: clickWhere,
      orderBy: [{ clickedAt: "desc" }, { id: "desc" }],
      skip: (requestedPage - 1) * pageSize,
      take: pageSize,
      select: { clickId: true, clickedAt: true, destinationUrl: true, trackingTokens: true },
    }),
    prisma.$queryRaw<RecentConversionRow[]>`
      WITH recent_conversions AS (
        SELECT conv.id,
               conv.event_type AS "eventType",
               conv.event_id AS "eventId",
               conv.occurred_at AS "occurredAt",
               conv.received_at AS "receivedAt",
               conv.value_minor::text AS "valueMinor",
               conv.currency
        FROM conversions conv
        JOIN clicks cl ON cl.id = conv.click_record_id
        WHERE ${Prisma.join(recentConversionConditions, " AND ")}
        ORDER BY conv.received_at DESC
        LIMIT 25
      )
      SELECT rc.id,
             rc."eventType",
             rc."eventId",
             rc."occurredAt",
             rc."receivedAt",
             rc."valueMinor",
             rc.currency,
             COALESCE(
               (
                 SELECT json_agg(
                   json_build_object('status', op.status::text, 'lastError', op.last_error)
                 )
                 FROM outbound_postbacks op
                 WHERE op.conversion_id = rc.id
               ),
               '[]'::json
             ) AS "outboundPostbacks"
      FROM recent_conversions rc
      ORDER BY rc."receivedAt" DESC
    `,
    prisma.$queryRaw<DeliveryFailureRow[]>`
      SELECT op.id,
             op.status::text AS status,
             op.attempt_count AS "attemptCount",
             op.last_error AS "lastError",
             op.updated_at AS "updatedAt",
             conv.event_type AS "conversionEventType",
             conv.event_id AS "conversionEventId"
      FROM outbound_postbacks op
      JOIN conversions conv ON conv.id = op.conversion_id
      JOIN clicks cl ON cl.id = conv.click_record_id
      WHERE cl.campaign_id = ${campaignId}::uuid
        AND op.status IN ('retryable_failed'::outbound_postback_status, 'permanently_failed'::outbound_postback_status)
      ORDER BY op.updated_at DESC
      LIMIT 25
    `,
  ]);

  const recentConversions = rawRecentConversions.map((row) => ({
    id: row.id,
    eventType: row.eventType,
    eventId: row.eventId,
    occurredAt: toDate(row.occurredAt),
    receivedAt: toDate(row.receivedAt),
    valueMinor: BigInt(row.valueMinor),
    currency: row.currency,
    outboundPostbacks: parseConversionPostbacks(row.outboundPostbacks),
  }));

  const deliveryFailures = rawDeliveryFailures.map((row) => ({
    id: row.id,
    status: row.status,
    attemptCount: Number(row.attemptCount),
    lastError: row.lastError,
    updatedAt: toDate(row.updatedAt),
    conversion: {
      eventType: row.conversionEventType,
      eventId: row.conversionEventId,
    },
  }));

  const totalVisits = metrics.clicks;
  const pageCount = Math.max(1, Math.ceil(totalVisits / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const recentClicks = totalVisits === 0
    ? []
    : requestedPage > pageCount
      ? await prisma.click.findMany({
          where: clickWhere,
          orderBy: [{ clickedAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: { clickId: true, clickedAt: true, destinationUrl: true, trackingTokens: true },
        })
      : initialRecentClicks;

  const setupCampaign: CampaignSetupInput = {
    id: campaign.id,
    slug: campaign.slug,
    name: campaign.name,
    status: campaign.status,
    trackingMode: campaign.trackingMode,
    destinationUrl: campaign.destinationUrl,
    offerId: campaign.offerId,
    defaultCurrency: campaign.defaultCurrency,
    allowedTrackingParameters: campaign.allowedTrackingParameters,
    trafficSource: campaign.trafficSourceType !== null && campaign.trafficSourceEnabled !== null
      ? {
          type: campaign.trafficSourceType,
          enabled: campaign.trafficSourceEnabled,
          configuration: campaign.trafficSourceConfiguration,
        }
      : null,
  };

  return {
    campaign: {
      id: campaign.id,
      slug: campaign.slug,
      name: campaign.name,
      status: campaign.status as CampaignStatus,
      destinationUrl: campaign.destinationUrl,
      defaultCurrency: campaign.defaultCurrency,
      trafficSourceName: campaign.trafficSourceName ?? null,
    },
    ...(options.includeSetup ? { setupCampaign } : {}),
    metrics,
    dailyMetrics,
    recentClicks,
    visitPagination: { page, pageSize, total: totalVisits, pageCount },
    recentConversions,
    deliveryFailures,
  };
}
