import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/database/prisma";
import {
  getCustomConversionCounts,
  includedCustomConversionColumns,
  type CustomConversionColumn,
} from "@/lib/admin/custom-conversion-metrics";
import { safeTrafficSourceConfiguration } from "@/lib/admin/traffic-sources";

type TrafficSourceActivity = {
  trafficSourceId: string;
  eventType: string | null;
  count: bigint;
};

export type TrafficSourcesWorkspaceFilters = {
  from?: Date;
  to?: Date;
};

export type TrafficSourceWorkspaceRow = {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
  configuration: Record<string, unknown>;
  visits: number;
  conversions: number;
  customConversionCounts: Record<string, number>;
};

export type TrafficSourcesWorkspace = {
  rows: TrafficSourceWorkspaceRow[];
  customConversions: CustomConversionColumn[];
};

export async function getTrafficSourcesWorkspace(
  ownerId: string,
  filters: TrafficSourcesWorkspaceFilters = {},
): Promise<TrafficSourcesWorkspace> {
  const clickFromClause = filters.from ? Prisma.sql`AND clicks.clicked_at >= ${filters.from}` : Prisma.empty;
  const clickToClause = filters.to ? Prisma.sql`AND clicks.clicked_at < ${filters.to}` : Prisma.empty;
  const conversionFromClause = filters.from ? Prisma.sql`AND conversions.occurred_at >= ${filters.from}` : Prisma.empty;
  const conversionToClause = filters.to ? Prisma.sql`AND conversions.occurred_at < ${filters.to}` : Prisma.empty;

  const [customConversions, sources, activity] = await Promise.all([
    prisma.customConversion.findMany({
      where: { ownerId, includeInConversions: true },
      select: { id: true, name: true, eventValues: true, includeInConversions: true },
    }),
    prisma.trafficSource.findMany({
      where: { ownerId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, type: true, enabled: true, configuration: true },
    }),
    prisma.$queryRaw<TrafficSourceActivity[]>`
      WITH owner_sources AS (
        SELECT id
        FROM traffic_sources
        WHERE owner_id = ${ownerId}::uuid
      )
      SELECT owner_sources.id AS "trafficSourceId", NULL::text AS "eventType", COUNT(*) AS count
      FROM owner_sources
      JOIN clicks ON clicks.traffic_source_id = owner_sources.id
      WHERE TRUE ${clickFromClause} ${clickToClause}
      GROUP BY owner_sources.id
      UNION ALL
      SELECT owner_sources.id AS "trafficSourceId", conversions.event_type AS "eventType", COUNT(*) AS count
      FROM owner_sources
      JOIN clicks ON clicks.traffic_source_id = owner_sources.id
      JOIN conversions ON conversions.click_record_id = clicks.id
      WHERE TRUE ${conversionFromClause} ${conversionToClause}
      GROUP BY owner_sources.id, conversions.event_type
    `,
  ]);

  const visitsBySource = new Map<string, number>();
  const conversionsBySource = new Map<string, { eventType: string; count: number }[]>();
  for (const { trafficSourceId, eventType, count } of activity) {
    if (eventType === null) {
      visitsBySource.set(trafficSourceId, Number(count));
      continue;
    }
    const eventCounts = conversionsBySource.get(trafficSourceId) ?? [];
    eventCounts.push({ eventType, count: Number(count) });
    conversionsBySource.set(trafficSourceId, eventCounts);
  }

  const includedColumns = includedCustomConversionColumns(customConversions);
  const rows: TrafficSourceWorkspaceRow[] = sources.map((source) => {
    const eventCounts = conversionsBySource.get(source.id) ?? [];
    return {
      ...source,
      configuration: safeTrafficSourceConfiguration(source.configuration),
      visits: visitsBySource.get(source.id) ?? 0,
      conversions: eventCounts.reduce((total, event) => total + event.count, 0),
      customConversionCounts: getCustomConversionCounts(eventCounts, includedColumns),
    };
  });

  return { rows, customConversions: includedColumns };
}
