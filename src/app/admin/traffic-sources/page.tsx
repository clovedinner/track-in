import Link from "next/link";
import type { Metadata } from "next";
import DateRangeBar from "@/app/admin/components/date-range-bar";
import TrafficSourceCreateModal from "./traffic-source-create-modal";
import TrafficSourcesTable, { type TrafficSourceRow } from "./traffic-sources-table";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange } from "@/lib/date-range";
import { getTrafficSourcesWorkspace } from "@/lib/admin/traffic-sources-data";

export const metadata: Metadata = { title: "Traffic sources | Trakio", description: "Configure ad-platform traffic sources." };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function TrafficSourcesPage({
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
  const { rows, customConversions } = await getTrafficSourcesWorkspace(user.id, {
    from: dateRange.from,
    to: dateRange.to,
  });
  const tableRows: TrafficSourceRow[] = rows;
  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-5 border-b-2 border-[#121212] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/admin" className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D02020] hover:underline">
            Trakio / configuration
          </Link>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">Traffic sources</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#121212]">
            Connect a traffic source and preserve the tokens needed for attribution.
          </p>
        </div>
        <TrafficSourceCreateModal />
      </header>
      <div className="mt-6">
        <DateRangeBar
          basePath="/admin/traffic-sources"
          activePreset={dateRange.preset}
          fromInput={dateRange.fromInput}
          toInput={dateRange.toInput}
          timezone={dateRange.timezone}
        />
      </div>
      <TrafficSourcesTable rows={tableRows} customConversions={customConversions} />
    </main>
  );
}
