import { Prisma } from "@/generated/prisma/client";
import type { OutboundPostbackStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/database/prisma";
import {
  deliveryHealthStatuses,
  destinationHost,
  sanitizeDiagnostic,
  type DeliveryHealthStatus,
} from "@/lib/admin/delivery-health";

type StatusCountRow = {
  status: string;
  count: bigint;
};

type DeliveryHealthPostbackRow = {
  id: string;
  destination: string;
  status: OutboundPostbackStatus;
  attemptCount: number;
  nextAttemptAt: Date | string | null;
  lastResponseStatus: number | null;
  lastResponseSummary: string | null;
  lastError: string | null;
  deliveredAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  conversionId: string;
  conversionEventId: string;
  conversionEventType: string;
  conversionValueMinor: string;
  conversionCurrency: string;
  clickId: string;
  campaignSlug: string;
  campaignName: string;
  trafficSourceId: string;
  trafficSourceName: string;
  trafficSourceType: string;
};

export type DeliveryHealthWorkspaceOptions = {
  status?: DeliveryHealthStatus;
  limit?: number;
  cursor?: string;
};

export type DeliveryHealthPostback = {
  id: string;
  destination_host: string | null;
  status: OutboundPostbackStatus;
  attempt_count: number;
  next_attempt_at: string | null;
  last_response_status: number | null;
  last_response_summary: string | null;
  last_error: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
  conversion: {
    id: string;
    event_id: string;
    event_type: string;
    value_minor: string;
    currency: string;
    click_id: string;
    campaign: { slug: string; name: string };
  };
  traffic_source: { id: string; name: string; type: string };
};

export type DeliveryHealthWorkspaceResponse = {
  status: DeliveryHealthStatus | "all";
  counts: Record<DeliveryHealthStatus, number>;
  postbacks: DeliveryHealthPostback[];
  pagination: {
    limit: number;
    next_cursor: string | null;
  };
};

function toRequiredIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIsoString(value: Date | string | null): string | null {
  if (value === null) return null;
  return toRequiredIsoString(value);
}

export async function getDeliveryHealthWorkspace(
  ownerId: string,
  options: DeliveryHealthWorkspaceOptions = {},
): Promise<DeliveryHealthWorkspaceResponse> {
  const { status, cursor } = options;
  const limit = options.limit ?? 50;

  const statusClause = status
    ? Prisma.sql`AND op.status = ${status}::outbound_postback_status`
    : Prisma.empty;
  const cursorCte = cursor
    ? Prisma.sql`
        WITH cursor_row AS (
          SELECT op.created_at, op.id
          FROM outbound_postbacks op
          JOIN traffic_sources ts ON ts.id = op.traffic_source_id AND ts.owner_id = ${ownerId}::uuid
          WHERE op.id = ${cursor}::uuid
        )
      `
    : Prisma.empty;
  const cursorJoin = cursor
    ? Prisma.sql`JOIN cursor_row ON (op.created_at, op.id) < (cursor_row.created_at, cursor_row.id)`
    : Prisma.empty;

  const [countRows, postbacks] = await Promise.all([
    prisma.$queryRaw<StatusCountRow[]>`
      SELECT op.status::text AS status, COUNT(*) AS count
      FROM outbound_postbacks op
      JOIN traffic_sources ts ON ts.id = op.traffic_source_id AND ts.owner_id = ${ownerId}::uuid
      JOIN conversions conv ON conv.id = op.conversion_id
      JOIN clicks cl ON cl.id = conv.click_record_id
      JOIN campaigns camp ON camp.id = cl.campaign_id AND camp.owner_id = ${ownerId}::uuid
      GROUP BY op.status
    `,
    prisma.$queryRaw<DeliveryHealthPostbackRow[]>`
      ${cursorCte}
      SELECT
        op.id,
        op.destination,
        op.status::text AS status,
        op.attempt_count AS "attemptCount",
        op.next_attempt_at AS "nextAttemptAt",
        op.last_response_status AS "lastResponseStatus",
        op.last_response_summary AS "lastResponseSummary",
        op.last_error AS "lastError",
        op.delivered_at AS "deliveredAt",
        op.created_at AS "createdAt",
        op.updated_at AS "updatedAt",
        conv.id AS "conversionId",
        conv.event_id AS "conversionEventId",
        conv.event_type AS "conversionEventType",
        conv.value_minor::text AS "conversionValueMinor",
        conv.currency AS "conversionCurrency",
        cl.click_id AS "clickId",
        camp.slug AS "campaignSlug",
        camp.name AS "campaignName",
        ts.id AS "trafficSourceId",
        ts.name AS "trafficSourceName",
        ts.type AS "trafficSourceType"
      FROM outbound_postbacks op
      ${cursorJoin}
      JOIN traffic_sources ts ON ts.id = op.traffic_source_id AND ts.owner_id = ${ownerId}::uuid
      JOIN conversions conv ON conv.id = op.conversion_id
      JOIN clicks cl ON cl.id = conv.click_record_id
      JOIN campaigns camp ON camp.id = cl.campaign_id AND camp.owner_id = ${ownerId}::uuid
      WHERE TRUE ${statusClause}
      ORDER BY op.created_at DESC, op.id DESC
      LIMIT ${limit + 1}
    `,
  ]);

  const countByStatus = new Map<string, number>();
  for (const row of countRows) {
    countByStatus.set(row.status, Number(row.count));
  }

  const counts = Object.fromEntries(
    deliveryHealthStatuses.map((currentStatus) => [currentStatus, countByStatus.get(currentStatus) ?? 0]),
  ) as Record<DeliveryHealthStatus, number>;

  return {
    status: status ?? "all",
    counts,
    postbacks: postbacks.slice(0, limit).map((postback) => ({
      id: postback.id,
      destination_host: destinationHost(postback.destination),
      status: postback.status,
      attempt_count: Number(postback.attemptCount),
      next_attempt_at: toNullableIsoString(postback.nextAttemptAt),
      last_response_status: postback.lastResponseStatus,
      last_response_summary: sanitizeDiagnostic(postback.lastResponseSummary),
      last_error: sanitizeDiagnostic(postback.lastError),
      delivered_at: toNullableIsoString(postback.deliveredAt),
      created_at: toRequiredIsoString(postback.createdAt),
      updated_at: toRequiredIsoString(postback.updatedAt),
      conversion: {
        id: postback.conversionId,
        event_id: postback.conversionEventId,
        event_type: postback.conversionEventType,
        value_minor: postback.conversionValueMinor,
        currency: postback.conversionCurrency,
        click_id: postback.clickId,
        campaign: {
          slug: postback.campaignSlug,
          name: postback.campaignName,
        },
      },
      traffic_source: {
        id: postback.trafficSourceId,
        name: postback.trafficSourceName,
        type: postback.trafficSourceType,
      },
    })),
    pagination: {
      limit,
      next_cursor: postbacks.length > limit ? postbacks[limit - 1]?.id ?? null : null,
    },
  };
}
