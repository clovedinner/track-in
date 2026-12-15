import Link from "next/link";
import type { Metadata } from "next";
import AdminNavigation from "@/app/admin/admin-navigation";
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
  return <main className="min-h-screen bg-[#F0F0F0] text-[#121212]"><AdminNavigation pathname="/admin/traffic-sources" /><div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
    <header className="flex flex-col gap-5 border-b-2 border-[#121212] pb-8 sm:flex-row sm:items-end sm:justify-between"><div><Link href="/admin" className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D02020] hover:underline">Trakio / private</Link><h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">Traffic sources</h1><p className="mt-3 max-w-xl text-sm leading-6 text-[#121212]">Connect a traffic source and preserve the tokens needed for attribution.</p></div><TrafficSourceCreateModal /></header>
    <TrafficSourcesTable rows={tableRows} customConversions={customConversions} />
  </div></main>;
}
