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

export async function getCampaignList(filters: CampaignListFilters = {}): Promise<CampaignListRow[]> {
  return (await getCampaignListView(filters)).rows;
}

export async function getCampaignListView(filters: CampaignListFilters) {
  const [campaignRows, customConversions] = await Promise.all([
    prisma.campaign.findMany({
      where: {
        ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.search ? { OR: [{ name: { contains: filters.search, mode: "insensitive" } }, { slug: { contains: filters.search, mode: "insensitive" } }] } : {}),
      },
      orderBy: filters.sort === "name" ? { name: filters.direction ?? "desc" } : { createdAt: filters.direction ?? "desc" },
      select: {
        id: true,
        slug: true,
        name: true,
        status: true,
        trackingMode: true,
        destinationUrl: true,
        trafficSourceId: true,
        offerId: true,
        defaultCurrency: true,
        allowedTrackingParameters: true,
        createdAt: true,
        trafficSource: { select: { name: true } },
      },
    }),
    filters.ownerId
      ? prisma.customConversion.findMany({ where: { ownerId: filters.ownerId, includeInConversions: true }, select: { id: true, name: true, eventValues: true, includeInConversions: true } })
      : Promise.resolve([] as CustomConversionColumn[]),
  ]);

  if (campaignRows.length === 0) return { rows: [], customConversions };

  type CampaignActivityRow = { campaignId: string; eventType: string | null; count: bigint; revenueMinor: string };
  const clickConditions: Prisma.Sql[] = [
    Prisma.sql`clicks.campaign_id IN (${Prisma.join(campaignRows.map(({ id }) => Prisma.sql`${id}::uuid`))})`,
  ];
  if (filters.from) clickConditions.push(Prisma.sql`clicks.clicked_at >= ${filters.from}`);
  if (filters.to) clickConditions.push(Prisma.sql`clicks.clicked_at < ${filters.to}`);

  const conversionConditions: Prisma.Sql[] = [
    Prisma.sql`clicks.campaign_id IN (${Prisma.join(campaignRows.map(({ id }) => Prisma.sql`${id}::uuid`))})`,
  ];
  if (filters.from) conversionConditions.push(Prisma.sql`conversions.occurred_at >= ${filters.from}`);
  if (filters.to) conversionConditions.push(Prisma.sql`conversions.occurred_at < ${filters.to}`);

  const activity = await prisma.$queryRaw<CampaignActivityRow[]>`
    SELECT clicks.campaign_id AS "campaignId",
           NULL::text AS "eventType",
           COUNT(*) AS count,
           '0'::text AS "revenueMinor"
    FROM clicks
    WHERE ${Prisma.join(clickConditions, " AND ")}
    GROUP BY clicks.campaign_id
    UNION ALL
    SELECT clicks.campaign_id AS "campaignId",
           conversions.event_type AS "eventType",
           COUNT(*) AS count,
           COALESCE(SUM(conversions.value_minor), 0)::text AS "revenueMinor"
    FROM conversions
    JOIN clicks ON clicks.id = conversions.click_record_id
    WHERE ${Prisma.join(conversionConditions, " AND ")}
    GROUP BY clicks.campaign_id, conversions.event_type
  `;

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
      status: campaign.status,
      trackingMode: campaign.trackingMode,
      destinationUrl: campaign.destinationUrl,
      trafficSourceId: campaign.trafficSourceId,
      offerId: campaign.offerId,
      defaultCurrency: campaign.defaultCurrency,
      allowedTrackingParameters: campaign.allowedTrackingParameters,
      trafficSourceName: campaign.trafficSource?.name ?? null,
      createdAt: campaign.createdAt,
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
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId, ...(filters.ownerId ? { ownerId: filters.ownerId } : {}) },
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      trackingMode: true,
      destinationUrl: true,
      offerId: true,
      defaultCurrency: true,
      allowedTrackingParameters: true,
      trafficSource: { select: { name: true, type: true, enabled: true, configuration: true } },
    },
  });
  if (!campaign) return null;

  const pageSize = Math.min(100, Math.max(1, Math.floor(options.visitsPageSize ?? 25)));
  const requestedPage = Math.max(1, Math.floor(options.visitsPage ?? 1));
  const clickWhere: Prisma.ClickWhereInput = {
    campaignId,
    ...(filters.trafficSourceId ? { trafficSourceId: filters.trafficSourceId } : {}),
    clickedAt: filters.from || filters.to ? { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lt: filters.to } : {}) } : undefined,
  };
  const [metrics, dailyMetrics, initialRecentClicks, recentConversions, deliveryFailures] = await Promise.all([
    getOverviewMetrics({ ...filters, campaignId }),
    getCampaignDailyMetrics(campaignId, filters),
    prisma.click.findMany({
      where: clickWhere,
      orderBy: [{ clickedAt: "desc" }, { id: "desc" }],
      skip: (requestedPage - 1) * pageSize,
      take: pageSize,
      select: { clickId: true, clickedAt: true, destinationUrl: true, trackingTokens: true },
    }),
    prisma.conversion.findMany({
      where: { click: { campaignId }, ...(filters.eventType ? { eventType: filters.eventType } : {}), occurredAt: filters.from || filters.to ? { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lt: filters.to } : {}) } : undefined },
      orderBy: { receivedAt: "desc" },
      take: 25,
      select: { id: true, eventType: true, eventId: true, occurredAt: true, receivedAt: true, valueMinor: true, currency: true, outboundPostbacks: { select: { status: true, lastError: true } } },
    }),
    prisma.outboundPostback.findMany({
      where: { status: { in: ["retryable_failed", "permanently_failed"] }, conversion: { click: { campaignId } } },
      orderBy: { updatedAt: "desc" },
      take: 25,
      select: { id: true, status: true, attemptCount: true, lastError: true, updatedAt: true, conversion: { select: { eventType: true, eventId: true } } },
    }),
  ]);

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
    trafficSource: campaign.trafficSource
      ? {
          type: campaign.trafficSource.type,
          enabled: campaign.trafficSource.enabled,
          configuration: campaign.trafficSource.configuration,
        }
      : null,
  };

  return {
    campaign: {
      id: campaign.id,
      slug: campaign.slug,
      name: campaign.name,
      status: campaign.status,
      destinationUrl: campaign.destinationUrl,
      defaultCurrency: campaign.defaultCurrency,
      trafficSourceName: campaign.trafficSource?.name ?? null,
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
