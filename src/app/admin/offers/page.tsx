import type { Metadata } from "next";
import DateRangeBar from "@/app/admin/components/date-range-bar";
import OffersClient from "./offers-client";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange } from "@/lib/date-range";
import { getOffersWorkspace } from "@/lib/admin/offers-data";

export const metadata: Metadata = { title: "Offers | Trakio", description: "Offers and conversion performance." };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function OffersPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const [params, user] = await Promise.all([searchParams, requireCurrentUser()]);
  const resolvedParams = params ?? {};
  const dateRange = resolveDateRange(
    {
      range: first(resolvedParams.range),
      from: first(resolvedParams.from),
      to: first(resolvedParams.to),
    },
    user.timezone,
    { defaultPreset: "today" },
  );
  const { offers, customConversions } = await getOffersWorkspace(user.id, {
    from: dateRange.from,
    to: dateRange.to,
  });

  const queryParams = new URLSearchParams();
  if (dateRange.preset === "custom") {
    if (dateRange.fromInput) queryParams.set("from", dateRange.fromInput);
    if (dateRange.toInput) queryParams.set("to", dateRange.toInput);
  } else {
    queryParams.set("range", dateRange.preset);
  }
  const queryString = queryParams.toString();

  const initialOffers = offers.map((offer) => ({
    ...offer,
    createdAt: offer.createdAt.toISOString(),
  }));

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <OffersClient
        key={queryString}
        initialOffers={initialOffers}
        initialCustomConversions={customConversions}
        queryString={queryString}
        dateRangeBar={
          <DateRangeBar
            basePath="/admin/offers"
            activePreset={dateRange.preset}
            fromInput={dateRange.fromInput}
            toInput={dateRange.toInput}
            timezone={dateRange.timezone}
          />
        }
      />
    </main>
  );
}
