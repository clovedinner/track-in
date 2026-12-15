import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import AdminNavigation from "@/app/admin/admin-navigation";
import CampaignsTable from "@/app/admin/campaigns/campaigns-table";
import { getCampaignListView, parseCampaignListFilters } from "@/lib/admin/campaign-views";
import { getCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange, type DateRangePreset } from "@/lib/date-range";

export const metadata: Metadata = { title: "Campaigns | Trakio", description: "Private campaign performance." };
export const dynamic = "force-dynamic";

const DATE_PRESETS: ReadonlyArray<{ value: DateRangePreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
];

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

  function presetHref(preset: DateRangePreset) {
    const query = new URLSearchParams();
    if (preset !== "today") query.set("range", preset);
    if (filters.search) query.set("q", filters.search);
    if (filters.status) query.set("status", filters.status);
    if (filters.sort && filters.sort !== "createdAt") query.set("sort", filters.sort);
    if (filters.direction === "asc") query.set("direction", "asc");
    const search = query.toString();
    return `/admin/campaigns${search ? `?${search}` : ""}`;
  }

  return <main className="min-h-screen bg-[#F0F0F0] text-[#121212]"><AdminNavigation pathname="/admin/campaigns" /><div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
    <header className="flex flex-col gap-5 border-b-2 border-[#121212] pb-8 sm:flex-row sm:items-end sm:justify-between"><div><Link href="/admin" className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D02020] hover:underline">Trakio / private</Link><h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">Campaigns</h1><p className="mt-3 max-w-xl text-sm leading-6">See every campaign’s routing, status, and persisted performance in one place.</p></div><div className="flex flex-wrap gap-4 text-sm font-semibold"><Link href="/admin/campaigns/new" className="bg-[#121212] px-4 py-2.5 text-white hover:bg-[#D02020]">New campaign +</Link><Link href="/admin" className="py-2.5 text-[#D02020] hover:underline">Back to dashboard →</Link></div></header>
    <section className="mt-8 border-2 border-[#121212] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Date range presets">
          {DATE_PRESETS.map((preset) => {
            const active = dateRange.preset === preset.value;
            return (
              <Link
                key={preset.value}
                href={presetHref(preset.value)}
                className={`border-2 border-[#121212] px-3 py-1.5 text-xs font-semibold ${active ? "bg-[#121212] text-white" : "bg-white text-[#121212] hover:bg-[#F0F0F0]"}`}
              >
                {preset.label}
              </Link>
            );
          })}
        </div>
        <p className="text-xs text-[#3e4855]">Dates in {dateRange.timezone}</p>
      </div>
      <form className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px_140px_140px_140px_auto] sm:items-end" method="get">
        <label className="text-xs font-semibold uppercase tracking-[0.12em]">Search<input id="campaign-search" name="q" defaultValue={filters.search ?? ""} placeholder="Name or slug" className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20" /></label>
        <label className="text-xs font-semibold uppercase tracking-[0.12em]">From<input type="date" name="from" defaultValue={dateRange.fromInput} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20" /></label>
        <label className="text-xs font-semibold uppercase tracking-[0.12em]">To<input type="date" name="to" defaultValue={dateRange.toInput} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20" /></label>
        <label className="text-xs font-semibold uppercase tracking-[0.12em]">Status<select id="campaign-status" name="status" defaultValue={filters.status ?? ""} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20"><option value="">All statuses</option><option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option></select></label>
        <label className="text-xs font-semibold uppercase tracking-[0.12em]">Sort by<select id="campaign-sort" name="sort" defaultValue={filters.sort ?? "createdAt"} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#D02020] focus:ring-2 focus:ring-[#D02020]/20"><option value="createdAt">Newest</option><option value="name">Name</option><option value="clicks">Clicks</option><option value="conversions">Conversions</option></select></label>
        <button type="submit" className="border-2 border-[#121212] bg-[#121212] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D02020]">Apply</button>
      </form>
    </section>
    <CampaignsTable rows={rows} timezone={dateRange.timezone} customConversions={customConversions} />
  </div></main>;
}
