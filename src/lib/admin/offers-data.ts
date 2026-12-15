import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/database/prisma";
import {
  getCustomConversionCounts,
  includedCustomConversionColumns,
  type CustomConversionColumn,
} from "@/lib/admin/custom-conversion-metrics";

type OfferActivity = {
  offerId: string;
  eventType: string | null;
  count: bigint;
};

export type OffersWorkspaceFilters = {
  from?: Date;
  to?: Date;
};

export type OfferWorkspaceRow = {
  id: string;
  name: string;
  offerUrl: string | null;
  createdAt: Date;
  visits: number;
  conversions: number;
  errors: number;
  customConversionCounts: Record<string, number>;
};

export type OffersWorkspace = {
  offers: OfferWorkspaceRow[];
  customConversions: CustomConversionColumn[];
};

export async function getOffersWorkspace(
  ownerId: string,
  filters: OffersWorkspaceFilters = {},
): Promise<OffersWorkspace> {
  const clickFromClause = filters.from ? Prisma.sql`AND clicks.clicked_at >= ${filters.from}` : Prisma.empty;
  const clickToClause = filters.to ? Prisma.sql`AND clicks.clicked_at < ${filters.to}` : Prisma.empty;
  const conversionFromClause = filters.from ? Prisma.sql`AND conversions.occurred_at >= ${filters.from}` : Prisma.empty;
  const conversionToClause = filters.to ? Prisma.sql`AND conversions.occurred_at < ${filters.to}` : Prisma.empty;

  const [offers, customConversions, activity] = await Promise.all([
    prisma.offer.findMany({
      where: { ownerId },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, offerUrl: true, createdAt: true },
    }),
    prisma.customConversion.findMany({
      where: { ownerId, includeInConversions: true },
      select: { id: true, name: true, eventValues: true, includeInConversions: true },
    }),
    prisma.$queryRaw<OfferActivity[]>`
      WITH offer_campaigns AS (
        SELECT campaigns.id, campaigns.offer_id
        FROM campaigns
        JOIN offers ON offers.id = campaigns.offer_id
        WHERE offers.owner_id = ${ownerId}::uuid AND campaigns.owner_id = ${ownerId}::uuid
      )
      SELECT offer_campaigns.offer_id AS "offerId", NULL::text AS "eventType", COUNT(*) AS count
      FROM offer_campaigns
      JOIN clicks ON clicks.campaign_id = offer_campaigns.id
      WHERE TRUE ${clickFromClause} ${clickToClause}
      GROUP BY offer_campaigns.offer_id
      UNION ALL
      SELECT offer_campaigns.offer_id AS "offerId", conversions.event_type AS "eventType", COUNT(*) AS count
      FROM offer_campaigns
      JOIN clicks ON clicks.campaign_id = offer_campaigns.id
      JOIN conversions ON conversions.click_record_id = clicks.id
      WHERE TRUE ${conversionFromClause} ${conversionToClause}
      GROUP BY offer_campaigns.offer_id, conversions.event_type
    `,
  ]);

  const visitsByOffer = new Map<string, number>();
  const conversionsByOffer = new Map<string, { eventType: string; count: number }[]>();
  for (const { offerId, eventType, count } of activity) {
    if (eventType === null) {
      visitsByOffer.set(offerId, Number(count));
      continue;
    }
    const eventCounts = conversionsByOffer.get(offerId) ?? [];
    eventCounts.push({ eventType, count: Number(count) });
    conversionsByOffer.set(offerId, eventCounts);
  }

  const includedColumns = includedCustomConversionColumns(customConversions);
  const rows: OfferWorkspaceRow[] = offers.map((offer) => {
    const eventCounts = conversionsByOffer.get(offer.id) ?? [];
    return {
      ...offer,
      visits: visitsByOffer.get(offer.id) ?? 0,
      conversions: eventCounts.reduce((total, event) => total + event.count, 0),
      errors: 0,
      customConversionCounts: getCustomConversionCounts(eventCounts, includedColumns),
    };
  });

  return { offers: rows, customConversions: includedColumns };
}
