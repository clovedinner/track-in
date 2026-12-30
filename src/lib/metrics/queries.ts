import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { DEFAULT_TIMEZONE, isValidTimezone } from "@/lib/timezone";
import { calculateDashboardMetrics, type DashboardMetrics } from "./formulas";

export type DashboardFilters = {
  ownerId?: string;
  campaignIds?: string[];
  from?: Date;
  to?: Date;
  campaignId?: string;
  trafficSourceId?: string;
  eventType?: string;
  timezone?: string;
};

export type DashboardDb = Pick<PrismaClient, "click" | "conversion" | "outboundPostback"> & {
  $queryRaw?: PrismaClient["$queryRaw"];
};

export type OverviewMetrics = DashboardMetrics & {
  landedClicks?: number;
  pendingDeliveries: number;
  retryingDeliveries: number;
  permanentlyFailedDeliveries: number;
};

export type DailyMetric = DashboardMetrics & { date: string; landedClicks?: number };

type ClickSummaryRow = {
  clicks: bigint | number | string;
  landedClicks: bigint | number | string;
};

type DeliveryStatusCountRow = {
  status: string;
  count: bigint | number | string;
};

type DailyMetricRow = {
  date: string;
  clicks: bigint | number | string;
  landedClicks?: bigint | number | string;
  conversions: bigint | number | string;
  revenueMinor: string | bigint | number;
};

const deliveryStatuses = ["pending", "processing", "retryable_failed", "permanently_failed"] as const;

function resolveTimezone(timezone?: string): string {
  return timezone && isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
}

function dateWhere(from?: Date, to?: Date): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) };
}

function hasEmptyCampaignScope(filters: DashboardFilters): boolean {
  if (filters.campaignIds === undefined) return false;
  if (filters.campaignIds.length === 0) return true;
  if (filters.campaignId && !filters.campaignIds.includes(filters.campaignId)) return true;
  return false;
}

function scopedClickFilter(filters: DashboardFilters): Prisma.ClickWhereInput {
  const campaignScope: Prisma.ClickWhereInput = filters.campaignIds !== undefined
    ? (filters.campaignId ? { campaignId: filters.campaignId } : { campaignId: { in: filters.campaignIds } })
    : {
        ...(filters.campaignId ? { campaignId: filters.campaignId } : {}),
        ...(filters.ownerId ? { campaign: { ownerId: filters.ownerId } } : {}),
      };
  return {
    ...campaignScope,
    ...(filters.trafficSourceId ? { trafficSourceId: filters.trafficSourceId } : {}),
  };
}

function clickWhere(filters: DashboardFilters): Prisma.ClickWhereInput {
  return {
    clickedAt: dateWhere(filters.from, filters.to),
    ...scopedClickFilter(filters),
  };
}

function conversionWhere(filters: DashboardFilters): Prisma.ConversionWhereInput {
  return {
    occurredAt: dateWhere(filters.from, filters.to),
    ...(filters.eventType ? { eventType: filters.eventType } : {}),
    click: scopedClickFilter(filters),
  };
}

function bigintToNumber(value: bigint | number | string | null | undefined, field: string): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`${field} exceeds the dashboard numeric range.`);
    }
    return value;
  }
  const big = typeof value === "bigint" ? value : BigInt(value);
  if (big > BigInt(Number.MAX_SAFE_INTEGER) || big < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error(`${field} exceeds the dashboard numeric range.`);
  }
  return Number(big);
}

function buildClickSummaryQuery(filters: DashboardFilters): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];
  if (filters.from) conditions.push(Prisma.sql`cl.clicked_at >= ${filters.from}`);
  if (filters.to) conditions.push(Prisma.sql`cl.clicked_at < ${filters.to}`);
  if (filters.campaignId) {
    conditions.push(Prisma.sql`cl.campaign_id = ${filters.campaignId}::uuid`);
  } else if (filters.campaignIds && filters.campaignIds.length > 0) {
    conditions.push(
      Prisma.sql`cl.campaign_id IN (${Prisma.join(filters.campaignIds.map((id) => Prisma.sql`${id}::uuid`))})`,
    );
  }
  if (filters.trafficSourceId) conditions.push(Prisma.sql`cl.traffic_source_id = ${filters.trafficSourceId}::uuid`);
  const needsOwnerJoin = Boolean(filters.ownerId && !filters.campaignIds);
  if (needsOwnerJoin) conditions.push(Prisma.sql`ca.owner_id = ${filters.ownerId}::uuid`);

  const joinCampaign = needsOwnerJoin
    ? Prisma.sql`JOIN campaigns ca ON ca.id = cl.campaign_id`
    : Prisma.empty;
  const whereSql = conditions.length > 0
    ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`
    : Prisma.empty;

  return Prisma.sql`
    SELECT COUNT(*) AS clicks,
           COUNT(*) FILTER (WHERE cl.landed_at IS NOT NULL) AS "landedClicks"
    FROM clicks cl
    ${joinCampaign}
    ${whereSql}
  `;
}

function buildDeliveryStatusQuery(filters: DashboardFilters): Prisma.Sql {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`op.status IN ('pending'::outbound_postback_status, 'processing'::outbound_postback_status, 'retryable_failed'::outbound_postback_status, 'permanently_failed'::outbound_postback_status)`,
  ];
  if (filters.from) conditions.push(Prisma.sql`conv.occurred_at >= ${filters.from}`);
  if (filters.to) conditions.push(Prisma.sql`conv.occurred_at < ${filters.to}`);
  if (filters.campaignId) {
    conditions.push(Prisma.sql`cl.campaign_id = ${filters.campaignId}::uuid`);
  } else if (filters.campaignIds && filters.campaignIds.length > 0) {
    conditions.push(
      Prisma.sql`cl.campaign_id IN (${Prisma.join(filters.campaignIds.map((id) => Prisma.sql`${id}::uuid`))})`,
    );
  }
  if (filters.trafficSourceId) conditions.push(Prisma.sql`cl.traffic_source_id = ${filters.trafficSourceId}::uuid`);
  const needsOwnerJoin = Boolean(filters.ownerId && !filters.campaignIds);
  if (needsOwnerJoin) conditions.push(Prisma.sql`ca.owner_id = ${filters.ownerId}::uuid`);

  const joinCampaign = needsOwnerJoin
    ? Prisma.sql`JOIN campaigns ca ON ca.id = cl.campaign_id`
    : Prisma.empty;

  return Prisma.sql`
    SELECT op.status::text AS status, COUNT(*) AS count
    FROM outbound_postbacks op
    JOIN conversions conv ON conv.id = op.conversion_id
    JOIN clicks cl ON cl.id = conv.click_record_id
    ${joinCampaign}
    WHERE ${Prisma.join(conditions, " AND ")}
    GROUP BY op.status
  `;
}

function buildCampaignDailyMetricsQuery(
  campaignId: string,
  filters: Omit<DashboardFilters, "campaignId">,
  timezone: string,
): Prisma.Sql {
  const clickConditions: Prisma.Sql[] = [Prisma.sql`cl.campaign_id = ${campaignId}::uuid`];
  if (filters.from) clickConditions.push(Prisma.sql`cl.clicked_at >= ${filters.from}`);
  if (filters.to) clickConditions.push(Prisma.sql`cl.clicked_at < ${filters.to}`);
  if (filters.trafficSourceId) clickConditions.push(Prisma.sql`cl.traffic_source_id = ${filters.trafficSourceId}::uuid`);
  if (filters.ownerId) clickConditions.push(Prisma.sql`ca.owner_id = ${filters.ownerId}::uuid`);

  const conversionConditions: Prisma.Sql[] = [Prisma.sql`cl.campaign_id = ${campaignId}::uuid`];
  if (filters.from) conversionConditions.push(Prisma.sql`conv.occurred_at >= ${filters.from}`);
  if (filters.to) conversionConditions.push(Prisma.sql`conv.occurred_at < ${filters.to}`);
  if (filters.trafficSourceId) conversionConditions.push(Prisma.sql`cl.traffic_source_id = ${filters.trafficSourceId}::uuid`);
  if (filters.ownerId) conversionConditions.push(Prisma.sql`ca.owner_id = ${filters.ownerId}::uuid`);
  if (filters.eventType) conversionConditions.push(Prisma.sql`conv.event_type = ${filters.eventType}`);

  const joinCampaign = filters.ownerId
    ? Prisma.sql`JOIN campaigns ca ON ca.id = cl.campaign_id`
    : Prisma.empty;

  return Prisma.sql`
    WITH click_days AS (
      SELECT
        TO_CHAR(DATE_TRUNC('day', cl.clicked_at AT TIME ZONE ${timezone}), 'YYYY-MM-DD') AS day,
        COUNT(*) AS clicks,
        COUNT(*) FILTER (WHERE cl.landed_at IS NOT NULL) AS landed_clicks
      FROM clicks cl
      ${joinCampaign}
      WHERE ${Prisma.join(clickConditions, " AND ")}
      GROUP BY 1
    ),
    conversion_days AS (
      SELECT
        TO_CHAR(DATE_TRUNC('day', conv.occurred_at AT TIME ZONE ${timezone}), 'YYYY-MM-DD') AS day,
        COUNT(*) AS conversions,
        COALESCE(SUM(conv.value_minor), 0) AS revenue_minor
      FROM conversions conv
      JOIN clicks cl ON cl.id = conv.click_record_id
      ${joinCampaign}
      WHERE ${Prisma.join(conversionConditions, " AND ")}
      GROUP BY 1
    )
    SELECT
      COALESCE(c.day, v.day) AS date,
      COALESCE(c.clicks, 0) AS clicks,
      COALESCE(c.landed_clicks, 0) AS "landedClicks",
      COALESCE(v.conversions, 0) AS conversions,
      COALESCE(v.revenue_minor, 0)::text AS "revenueMinor"
    FROM click_days c
    FULL OUTER JOIN conversion_days v ON v.day = c.day
    ORDER BY date ASC
  `;
}

export async function getOverviewMetrics(
  filters: DashboardFilters = {},
  db?: DashboardDb,
): Promise<OverviewMetrics> {
  if (hasEmptyCampaignScope(filters)) {
    return {
      ...calculateDashboardMetrics({ clicks: 0, conversions: 0, revenueMinor: 0 }),
      landedClicks: 0,
      pendingDeliveries: 0,
      retryingDeliveries: 0,
      permanentlyFailedDeliveries: 0,
    };
  }

  const database = db ?? (await import("@/lib/database/prisma")).prisma;
  const clickFilter = clickWhere(filters);
  const conversionFilter = conversionWhere(filters);

  if (typeof database.$queryRaw === "function") {
    const [clickSummaryRows, conversionAggregate, deliveryRows] = await Promise.all([
      database.$queryRaw<ClickSummaryRow[]>(buildClickSummaryQuery(filters)),
      database.conversion.aggregate({ where: conversionFilter, _count: { _all: true }, _sum: { valueMinor: true } }),
      database.$queryRaw<DeliveryStatusCountRow[]>(buildDeliveryStatusQuery(filters)),
    ]);

    const clicks = bigintToNumber(clickSummaryRows[0]?.clicks, "clicks");
    const landedClicks = bigintToNumber(clickSummaryRows[0]?.landedClicks, "landed clicks");
    let pendingDeliveries = 0;
    let retryingDeliveries = 0;
    let permanentlyFailedDeliveries = 0;
    for (const row of deliveryRows) {
      const count = bigintToNumber(row.count, "delivery count");
      if (row.status === "pending" || row.status === "processing") {
        pendingDeliveries += count;
      } else if (row.status === "retryable_failed") {
        retryingDeliveries += count;
      } else if (row.status === "permanently_failed") {
        permanentlyFailedDeliveries += count;
      }
    }

    const metrics = calculateDashboardMetrics({
      clicks,
      conversions: conversionAggregate._count._all,
      revenueMinor: bigintToNumber(conversionAggregate._sum.valueMinor, "revenue"),
    });
    return { ...metrics, landedClicks, pendingDeliveries, retryingDeliveries, permanentlyFailedDeliveries };
  }

  const deliveryConversionFilter = {
    occurredAt: dateWhere(filters.from, filters.to),
    click: scopedClickFilter(filters),
  };
  const [clicks, conversionAggregate, pendingDeliveries, retryingDeliveries, permanentlyFailedDeliveries] =
    await Promise.all([
      database.click.count({ where: clickFilter }),
      database.conversion.aggregate({ where: conversionFilter, _count: { _all: true }, _sum: { valueMinor: true } }),
      database.outboundPostback.count({ where: { status: { in: ["pending", "processing"] }, conversion: deliveryConversionFilter } }),
      database.outboundPostback.count({ where: { status: "retryable_failed", conversion: deliveryConversionFilter } }),
      database.outboundPostback.count({ where: { status: "permanently_failed", conversion: deliveryConversionFilter } }),
    ]);
  const metrics = calculateDashboardMetrics({
    clicks,
    conversions: conversionAggregate._count._all,
    revenueMinor: bigintToNumber(conversionAggregate._sum.valueMinor, "revenue"),
  });
  return { ...metrics, pendingDeliveries, retryingDeliveries, permanentlyFailedDeliveries };
}

export async function getCampaignDailyMetrics(
  campaignId: string,
  filters: Omit<DashboardFilters, "campaignId"> = {},
  db?: DashboardDb,
): Promise<DailyMetric[]> {
  const database = db ?? (await import("@/lib/database/prisma")).prisma;
  if (typeof database.$queryRaw !== "function") {
    throw new Error("getCampaignDailyMetrics requires a database client with $queryRaw.");
  }
  const timezone = resolveTimezone(filters.timezone);
  const rows = await database.$queryRaw<DailyMetricRow[]>(
    buildCampaignDailyMetricsQuery(campaignId, filters, timezone),
  );
  return rows.map((row) => ({
    date: row.date,
    landedClicks: bigintToNumber(row.landedClicks, "landed clicks"),
    ...calculateDashboardMetrics({
      clicks: bigintToNumber(row.clicks, "clicks"),
      conversions: bigintToNumber(row.conversions, "conversions"),
      revenueMinor: bigintToNumber(row.revenueMinor, "revenue"),
    }),
  }));
}

export { deliveryStatuses };
