import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/database/prisma";

export type ConversionFilters = {
  ownerId?: string;
  campaignIds?: string[];
  from?: Date;
  to?: Date;
  campaignId?: string;
  trafficSourceId?: string;
  eventType?: string;
  query?: string;
};

type WorkspacePostback = {
  id: string;
  status: string;
  attemptCount: number;
  lastError: string | null;
  lastResponseStatus: number | null;
  lastResponseSummary: string | null;
  updatedAt: Date;
};

type ConversionWorkspaceRow = {
  id: string;
  source: string;
  eventId: string;
  eventType: string;
  occurredAt: Date | string;
  receivedAt: Date | string;
  valueMinor: string;
  currency: string;
  validationState: string;
  transactionReference: string | null;
  clickRecordId: string;
  clickId: string;
  clickedAt: Date | string;
  clickIpAddress: string | null;
  clickUserAgent: string | null;
  clickReferrer: string | null;
  clickTrackingTokens: Prisma.JsonValue;
  trafficSourceId: string | null;
  trafficSourceName: string | null;
  trafficSourceType: string | null;
  campaignId: string;
  campaignName: string;
  campaignSlug: string;
  offerId: string | null;
  offerName: string | null;
  outboundPostbacks: unknown;
};

function jsonRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function escapeLikePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function parseWorkspacePostbacks(value: unknown): WorkspacePostback[] {
  if (!Array.isArray(value)) return [];
  const rows: WorkspacePostback[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.status !== "string") continue;
    rows.push({
      id: record.id,
      status: record.status,
      attemptCount: typeof record.attemptCount === "number" ? record.attemptCount : Number(record.attemptCount ?? 0),
      lastError: typeof record.lastError === "string" ? record.lastError : null,
      lastResponseStatus: typeof record.lastResponseStatus === "number" ? record.lastResponseStatus : null,
      lastResponseSummary: typeof record.lastResponseSummary === "string" ? record.lastResponseSummary : null,
      updatedAt: toDate(typeof record.updatedAt === "string" || record.updatedAt instanceof Date ? record.updatedAt : new Date(0)),
    });
  }
  return rows;
}

export async function getConversionWorkspace(filters: ConversionFilters = {}) {
  if (filters.campaignIds !== undefined) {
    if (filters.campaignIds.length === 0) return [];
    if (filters.campaignId && !filters.campaignIds.includes(filters.campaignId)) return [];
  }

  const eventType = filters.eventType?.trim();
  const query = filters.query?.trim();
  const conditions: Prisma.Sql[] = [];

  if (filters.from) conditions.push(Prisma.sql`conv.received_at >= ${filters.from}`);
  if (filters.to) conditions.push(Prisma.sql`conv.received_at < ${filters.to}`);
  if (eventType) conditions.push(Prisma.sql`LOWER(conv.event_type) = LOWER(${eventType})`);

  if (filters.campaignIds !== undefined) {
    if (filters.campaignId) {
      conditions.push(Prisma.sql`cl.campaign_id = ${filters.campaignId}::uuid`);
    } else {
      conditions.push(
        Prisma.sql`cl.campaign_id IN (${Prisma.join(filters.campaignIds.map((id) => Prisma.sql`${id}::uuid`))})`,
      );
    }
  } else {
    if (filters.campaignId) conditions.push(Prisma.sql`cl.campaign_id = ${filters.campaignId}::uuid`);
    if (filters.ownerId) conditions.push(Prisma.sql`ca.owner_id = ${filters.ownerId}::uuid`);
  }

  if (filters.trafficSourceId) conditions.push(Prisma.sql`cl.traffic_source_id = ${filters.trafficSourceId}::uuid`);
  if (query) {
    const pattern = escapeLikePattern(query);
    conditions.push(Prisma.sql`(cl.click_id ILIKE ${pattern} ESCAPE '\\' OR ca.name ILIKE ${pattern} ESCAPE '\\')`);
  }

  const whereSql = conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;

  const rows = await prisma.$queryRaw<ConversionWorkspaceRow[]>`
    WITH recent_conversions AS (
      SELECT conv.id,
             conv.source,
             conv.event_id AS "eventId",
             conv.event_type AS "eventType",
             conv.occurred_at AS "occurredAt",
             conv.received_at AS "receivedAt",
             conv.value_minor::text AS "valueMinor",
             conv.currency,
             conv.validation_state AS "validationState",
             conv.transaction_reference AS "transactionReference",
             cl.id AS "clickRecordId",
             cl.click_id AS "clickId",
             cl.clicked_at AS "clickedAt",
             cl.ip_address::text AS "clickIpAddress",
             cl.user_agent AS "clickUserAgent",
             cl.referrer AS "clickReferrer",
             cl.tracking_tokens AS "clickTrackingTokens",
             ts.id AS "trafficSourceId",
             ts.name AS "trafficSourceName",
             ts.type AS "trafficSourceType",
             ca.id AS "campaignId",
             ca.name AS "campaignName",
             ca.slug AS "campaignSlug",
             o.id AS "offerId",
             o.name AS "offerName"
      FROM conversions conv
      JOIN clicks cl ON cl.id = conv.click_record_id
      JOIN campaigns ca ON ca.id = cl.campaign_id
      LEFT JOIN offers o ON o.id = ca.offer_id
      LEFT JOIN traffic_sources ts ON ts.id = cl.traffic_source_id
      ${whereSql}
      ORDER BY conv.received_at DESC
      LIMIT 250
    )
    SELECT rc.*,
           COALESCE(
             (
               SELECT json_agg(
                 json_build_object(
                   'id', op.id,
                   'status', op.status::text,
                   'attemptCount', op.attempt_count,
                   'lastError', op.last_error,
                   'lastResponseStatus', op.last_response_status,
                   'lastResponseSummary', op.last_response_summary,
                   'updatedAt', op.updated_at
                 )
               )
               FROM outbound_postbacks op
               WHERE op.conversion_id = rc.id
             ),
             '[]'::json
           ) AS "outboundPostbacks"
    FROM recent_conversions rc
    ORDER BY rc."receivedAt" DESC
  `;

  return rows.map((row) => ({
    id: row.id,
    source: row.source,
    eventId: row.eventId,
    eventType: row.eventType,
    occurredAt: toDate(row.occurredAt),
    receivedAt: toDate(row.receivedAt),
    valueMinor: row.valueMinor,
    currency: row.currency,
    validationState: row.validationState,
    transactionReference: row.transactionReference,
    click: {
      id: row.clickRecordId,
      clickId: row.clickId,
      clickedAt: toDate(row.clickedAt),
      ipAddress: row.clickIpAddress,
      userAgent: row.clickUserAgent,
      referrer: row.clickReferrer,
      trackingTokens: row.clickTrackingTokens,
      trafficSource: row.trafficSourceId && row.trafficSourceName && row.trafficSourceType
        ? { id: row.trafficSourceId, name: row.trafficSourceName, type: row.trafficSourceType }
        : null,
      campaign: {
        id: row.campaignId,
        name: row.campaignName,
        slug: row.campaignSlug,
        offer: row.offerId && row.offerName ? { id: row.offerId, name: row.offerName } : null,
      },
    },
    outboundPostbacks: parseWorkspacePostbacks(row.outboundPostbacks),
    trackingTokens: jsonRecord(row.clickTrackingTokens),
  }));
}
