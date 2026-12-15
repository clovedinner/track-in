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

export async function getDeliveryHealthWorkspace(
  ownerId: string,
  options: DeliveryHealthWorkspaceOptions = {},
): Promise<DeliveryHealthWorkspaceResponse> {
  const { status, cursor } = options;
  const limit = options.limit ?? 50;

  const [countRows, postbacks] = await Promise.all([
    prisma.$queryRaw<StatusCountRow[]>`
      SELECT outbound_postbacks.status::text AS status, COUNT(*) AS count
      FROM outbound_postbacks
      JOIN conversions ON conversions.id = outbound_postbacks.conversion_id
      JOIN clicks ON clicks.id = conversions.click_record_id
      JOIN campaigns ON campaigns.id = clicks.campaign_id
      WHERE campaigns.owner_id = ${ownerId}::uuid
      GROUP BY outbound_postbacks.status
    `,
    prisma.outboundPostback.findMany({
      where: status
        ? { status, conversion: { click: { campaign: { ownerId } } } }
        : { conversion: { click: { campaign: { ownerId } } } },
      orderBy: [{ createdAt: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        destination: true,
        status: true,
        attemptCount: true,
        nextAttemptAt: true,
        lastResponseStatus: true,
        lastResponseSummary: true,
        lastError: true,
        deliveredAt: true,
        createdAt: true,
        updatedAt: true,
        conversion: {
          select: {
            id: true,
            eventId: true,
            eventType: true,
            valueMinor: true,
            currency: true,
            click: { select: { clickId: true, campaign: { select: { slug: true, name: true } } } },
          },
        },
        trafficSource: { select: { id: true, name: true, type: true } },
      },
    }),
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
      attempt_count: postback.attemptCount,
      next_attempt_at: postback.nextAttemptAt ? postback.nextAttemptAt.toISOString() : null,
      last_response_status: postback.lastResponseStatus,
      last_response_summary: sanitizeDiagnostic(postback.lastResponseSummary),
      last_error: sanitizeDiagnostic(postback.lastError),
      delivered_at: postback.deliveredAt ? postback.deliveredAt.toISOString() : null,
      created_at: postback.createdAt.toISOString(),
      updated_at: postback.updatedAt.toISOString(),
      conversion: {
        id: postback.conversion.id,
        event_id: postback.conversion.eventId,
        event_type: postback.conversion.eventType,
        value_minor: postback.conversion.valueMinor.toString(),
        currency: postback.conversion.currency,
        click_id: postback.conversion.click.clickId,
        campaign: postback.conversion.click.campaign,
      },
      traffic_source: postback.trafficSource,
    })),
    pagination: {
      limit,
      next_cursor: postbacks.length > limit ? postbacks[limit - 1]?.id ?? null : null,
    },
  };
}
