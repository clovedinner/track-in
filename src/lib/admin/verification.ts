import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/database/prisma";

type RecentClickRow = {
  clickId: string;
  clickedAt: Date | string;
  trackingTokens: Prisma.JsonValue;
  campaignName: string;
  campaignSlug: string;
};

type RecentConversionRow = {
  id: string;
  eventType: string;
  eventId: string;
  receivedAt: Date | string;
  valueMinor: string;
  currency: string;
  validationState: string;
  clickId: string;
  campaignName: string;
  outboundPostbacks: unknown;
};

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function parsePostbackStatuses(value: unknown): Array<{ status: string }> {
  if (!Array.isArray(value)) return [];
  const rows: Array<{ status: string }> = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.status === "string") {
      rows.push({ status: record.status });
    }
  }
  return rows;
}

async function resolveOwnerCampaignIds(ownerId?: string, provided?: string[]): Promise<string[] | undefined> {
  if (provided !== undefined) return provided;
  if (!ownerId) return undefined;
  const campaigns = await prisma.campaign.findMany({
    where: { ownerId },
    select: { id: true },
  });
  return campaigns.map((campaign) => campaign.id);
}

async function queryRecentClicksForCampaigns(campaignIds: string[]) {
  if (campaignIds.length === 0) return [];
  const idList = Prisma.join(campaignIds.map((id) => Prisma.sql`${id}::uuid`));
  const rows = await prisma.$queryRaw<RecentClickRow[]>`
    WITH top_ids AS (
      SELECT r.id, r.clicked_at
      FROM unnest(ARRAY[${idList}]::uuid[]) AS cid(id)
      CROSS JOIN LATERAL (
        SELECT cl.id, cl.clicked_at
        FROM clicks cl
        WHERE cl.campaign_id = cid.id
        ORDER BY cl.clicked_at DESC, cl.id DESC
        LIMIT 12
      ) r
      ORDER BY r.clicked_at DESC, r.id DESC
      LIMIT 12
    )
    SELECT cl.click_id AS "clickId",
           cl.clicked_at AS "clickedAt",
           cl.tracking_tokens AS "trackingTokens",
           ca.name AS "campaignName",
           ca.slug AS "campaignSlug"
    FROM top_ids t
    JOIN clicks cl ON cl.id = t.id
    JOIN campaigns ca ON ca.id = cl.campaign_id
    ORDER BY t.clicked_at DESC, t.id DESC
  `;
  return rows.map((row) => ({
    clickId: row.clickId,
    clickedAt: toDate(row.clickedAt),
    trackingTokens: row.trackingTokens,
    campaign: { name: row.campaignName, slug: row.campaignSlug },
  }));
}

async function queryRecentConversions(campaignIds?: string[]) {
  if (campaignIds !== undefined && campaignIds.length === 0) return [];
  const whereSql = campaignIds !== undefined
    ? Prisma.sql`WHERE cl.campaign_id IN (${Prisma.join(campaignIds.map((id) => Prisma.sql`${id}::uuid`))})`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<RecentConversionRow[]>`
    WITH recent_conversions AS (
      SELECT conv.id,
             conv.event_type AS "eventType",
             conv.event_id AS "eventId",
             conv.received_at AS "receivedAt",
             conv.value_minor::text AS "valueMinor",
             conv.currency,
             conv.validation_state AS "validationState",
             cl.click_id AS "clickId",
             ca.name AS "campaignName"
      FROM conversions conv
      JOIN clicks cl ON cl.id = conv.click_record_id
      JOIN campaigns ca ON ca.id = cl.campaign_id
      ${whereSql}
      ORDER BY conv.received_at DESC
      LIMIT 12
    )
    SELECT rc.id,
           rc."eventType",
           rc."eventId",
           rc."receivedAt",
           rc."valueMinor",
           rc.currency,
           rc."validationState",
           rc."clickId",
           rc."campaignName",
           COALESCE(
             (
               SELECT json_agg(json_build_object('status', op.status::text))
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
    eventType: row.eventType,
    eventId: row.eventId,
    receivedAt: toDate(row.receivedAt),
    valueMinor: BigInt(row.valueMinor),
    currency: row.currency,
    validationState: row.validationState,
    click: { clickId: row.clickId, campaign: { name: row.campaignName } },
    outboundPostbacks: parsePostbackStatuses(row.outboundPostbacks),
  }));
}

export async function getRecentDashboardActivity(
  ownerId?: string,
  options: { campaignIds?: string[] } = {},
) {
  const campaignIds = await resolveOwnerCampaignIds(ownerId, options.campaignIds);
  if (campaignIds !== undefined && campaignIds.length === 0) {
    return {
      recentClicks: [],
      recentConversions: [],
    };
  }

  const [recentClicks, recentConversions] = await Promise.all([
    campaignIds !== undefined
      ? queryRecentClicksForCampaigns(campaignIds)
      : prisma.$queryRaw<RecentClickRow[]>`
          SELECT cl.click_id AS "clickId",
                 cl.clicked_at AS "clickedAt",
                 cl.tracking_tokens AS "trackingTokens",
                 ca.name AS "campaignName",
                 ca.slug AS "campaignSlug"
          FROM clicks cl
          JOIN campaigns ca ON ca.id = cl.campaign_id
          ORDER BY cl.clicked_at DESC
          LIMIT 12
        `.then((rows) => rows.map((row) => ({
          clickId: row.clickId,
          clickedAt: toDate(row.clickedAt),
          trackingTokens: row.trackingTokens,
          campaign: { name: row.campaignName, slug: row.campaignSlug },
        }))),
    queryRecentConversions(campaignIds),
  ]);

  return {
    recentClicks,
    recentConversions,
  };
}

export async function getVerificationSnapshot(ownerId?: string) {
  const campaignIds = await resolveOwnerCampaignIds(ownerId);
  if (campaignIds !== undefined && campaignIds.length === 0) {
    return {
      clickCount: 0,
      conversionCount: 0,
      pendingDeliveryCount: 0,
      recentClicks: [],
      recentConversions: [],
    };
  }

  const [clickCount, conversionCount, pendingDeliveryCount, activity] =
    await Promise.all([
      prisma.click.count({ where: campaignIds !== undefined ? { campaignId: { in: campaignIds } } : undefined }),
      prisma.conversion.count({ where: campaignIds !== undefined ? { click: { campaignId: { in: campaignIds } } } : undefined }),
      prisma.outboundPostback.count({
        where: {
          status: { in: ["pending", "processing", "retryable_failed"] },
          ...(campaignIds !== undefined ? { conversion: { click: { campaignId: { in: campaignIds } } } } : {}),
        },
      }),
      getRecentDashboardActivity(ownerId, { campaignIds }),
    ]);

  return {
    clickCount,
    conversionCount,
    pendingDeliveryCount,
    recentClicks: activity.recentClicks,
    recentConversions: activity.recentConversions,
  };
}
