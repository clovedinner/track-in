import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { prisma } from "@/lib/database/prisma";
import { getConversionWorkspace, type ConversionFilters } from "@/lib/admin/conversions";
import ConversionsClient from "./conversions-client";
import { getCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange } from "@/lib/date-range";
import DateRangeBar from "@/app/admin/components/date-range-bar";

export const metadata: Metadata = { title: "Conversions | Trakio", description: "Inspect conversion events and captured attribution data." };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function first(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export default async function ConversionsPage({ searchParams }: { searchParams?: Promise<SearchParams> }) {
  const [params, user] = await Promise.all([
    searchParams ? searchParams.then((value) => value ?? {}) : Promise.resolve({} as SearchParams),
    getCurrentUser(),
  ]);
  if (!user) redirect("/auth/sign-in?next=%2Fadmin%2Fconversions");
  if (user.accountStatus !== "active") redirect("/admin/subscribe");

  const dateRange = resolveDateRange(
    { range: first(params.range), from: first(params.from), to: first(params.to) },
    user.timezone,
    { defaultPreset: "today" },
  );
  const [campaigns, trafficSources] = await Promise.all([
    prisma.campaign.findMany({ where: { ownerId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.trafficSource.findMany({ where: { ownerId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const campaignIds = campaigns.map((campaign) => campaign.id);
  const rawCampaignId = first(params.campaign);
  const rawTrafficSourceId = first(params.source);
  const hasInvalidUuidFilter = Boolean(
    (rawCampaignId && !UUID_PATTERN.test(rawCampaignId)) ||
    (rawTrafficSourceId && !UUID_PATTERN.test(rawTrafficSourceId)),
  );
  const filters: ConversionFilters = {
    ownerId: user.id,
    campaignIds: hasInvalidUuidFilter ? [] : campaignIds,
    from: dateRange.from,
    to: dateRange.to,
    campaignId: hasInvalidUuidFilter ? undefined : rawCampaignId,
    trafficSourceId: hasInvalidUuidFilter ? undefined : rawTrafficSourceId,
    eventType: first(params.event),
    query: first(params.q),
  };
  const [conversions, eventTypes] = campaignIds.length === 0
    ? [[], []]
    : await Promise.all([
        getConversionWorkspace(filters),
        prisma.conversion.findMany({ where: { click: { campaignId: { in: campaignIds } } }, distinct: ["eventType"], orderBy: { eventType: "asc" }, select: { eventType: true } }),
      ]);

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-4 border-b-2 border-[#121212] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D02020]">Trakio / private</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">Conversions.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6">Review every accepted event, the click that attributed it, captured traffic-source values, and the delivery result.</p>
        </div>
        <Link
          href="/admin/delivery-health"
          className="inline-flex min-h-10 shrink-0 items-center self-start border-2 border-[#121212] bg-[#FFFFFF] px-3.5 py-2 text-xs font-bold uppercase tracking-[0.08em] text-[#121212] shadow-[3px_3px_0_#121212] transition hover:bg-[#F0C020] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0] sm:self-auto"
        >
          Postback delivery log →
        </Link>
      </header>
      <div className="mt-6">
        <DateRangeBar
          basePath="/admin/conversions"
          activePreset={dateRange.preset}
          fromInput={dateRange.fromInput}
          toInput={dateRange.toInput}
          timezone={dateRange.timezone}
          preservedParams={{
            campaign: filters.campaignId,
            source: filters.trafficSourceId,
            event: filters.eventType,
            q: filters.query,
          }}
        />
      </div>
      <ConversionsClient
        initialConversions={conversions}
        campaigns={campaigns}
        trafficSources={trafficSources}
        eventTypes={eventTypes.map((row) => row.eventType)}
        initialFilters={{ ...params, from: dateRange.fromInput, to: dateRange.toInput }}
        activePreset={dateRange.preset}
        timezone={dateRange.timezone}
      />
    </main>
  );
}
