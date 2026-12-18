import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import CampaignsTable from "@/app/admin/campaigns/campaigns-table";
import DateRangeBar from "@/app/admin/components/date-range-bar";
import { getCampaignListView, parseCampaignListFilters } from "@/lib/admin/campaign-views";
import { getCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange } from "@/lib/date-range";

export const metadata: Metadata = { title: "Campaigns | Trakio", description: "Private campaign performance." };
export const dynamic = "force-dynamic";

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [input, user] = await Promise.all([searchParams, getCurrentUser()]);
  if (!user) redirect("/auth/sign-in?next=%2Fadmin%2Fcampaigns");
  if (user.accountStatus !== "active") redirect("/admin/subscribe");
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) if (typeof value === "string") params.set(key, value);
  const dateRange = resolveDateRange(
    { range: params.get("range"), from: params.get("from"), to: params.get("to") },
    user.timezone,
    { defaultPreset: "today" },
  );
  const filters = {
    ...parseCampaignListFilters(params),
    ownerId: user.id,
    from: dateRange.from,
    to: dateRange.to,
  };
  const { rows, customConversions } = await getCampaignListView(filters);

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-5 border-b-2 border-[#121212] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/admin" className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D02020] hover:underline">Trakio / private</Link>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">Campaigns</h1>
          <p className="mt-3 max-w-xl text-sm leading-6">See every campaign’s routing, status, and persisted performance in one place.</p>
        </div>
        <div className="flex flex-wrap gap-4 text-sm font-semibold">
          <Link href="/admin/campaigns/new" className="border-2 border-[#121212] bg-[#121212] px-4 py-2.5 text-white hover:bg-[#D02020]">New campaign +</Link>
          <Link href="/admin" className="py-2.5 text-[#D02020] hover:underline">Back to dashboard →</Link>
        </div>
      </header>

      <div className="mt-6 space-y-4">
        <DateRangeBar
          basePath="/admin/campaigns"
          activePreset={dateRange.preset}
          fromInput={dateRange.fromInput}
          toInput={dateRange.toInput}
          timezone={dateRange.timezone}
          preservedParams={{
            q: filters.search,
            status: filters.status,
            sort: filters.sort && filters.sort !== "createdAt" ? filters.sort : undefined,
            direction: filters.direction === "asc" ? "asc" : undefined,
          }}
        />
        <form className="grid gap-3 border-2 border-[#121212] bg-white p-4 sm:grid-cols-[minmax(0,1fr)_160px_160px_auto] sm:items-end" method="get" action="/admin/campaigns">
          {dateRange.preset === "custom" ? (
            <>
              {dateRange.fromInput ? <input type="hidden" name="from" value={dateRange.fromInput} /> : null}
              {dateRange.toInput ? <input type="hidden" name="to" value={dateRange.toInput} /> : null}
            </>
          ) : dateRange.preset !== "today" ? (
            <input type="hidden" name="range" value={dateRange.preset} />
          ) : null}
          <label className="text-xs font-semibold uppercase tracking-[0.12em]">Search<input id="campaign-search" name="q" defaultValue={filters.search ?? ""} placeholder="Name or slug" className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20" /></label>
          <label className="text-xs font-semibold uppercase tracking-[0.12em]">Status<select id="campaign-status" name="status" defaultValue={filters.status ?? ""} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20"><option value="">All statuses</option><option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option></select></label>
          <label className="text-xs font-semibold uppercase tracking-[0.12em]">Sort by<select id="campaign-sort" name="sort" defaultValue={filters.sort ?? "createdAt"} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20"><option value="createdAt">Newest</option><option value="name">Name</option><option value="clicks">Clicks</option><option value="conversions">Conversions</option></select></label>
          <button type="submit" className="border-2 border-[#121212] bg-[#121212] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D02020]">Apply</button>
        </form>
      </div>

      <CampaignsTable rows={rows} timezone={dateRange.timezone} customConversions={customConversions} />
    </main>
  );
}
