import Link from "next/link";
import type { Metadata } from "next";

import { prisma } from "@/lib/database/prisma";
import { getOverviewMetrics, type DashboardFilters } from "@/lib/metrics/queries";
import { getRecentDashboardActivity } from "@/lib/admin/verification";
import { logger } from "@/lib/observability/logger";
import AdminNavigation from "@/app/admin/admin-navigation";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange, type DateRangePreset } from "@/lib/date-range";

export const metadata: Metadata = {
  title: "Dashboard | Trakio",
  description: "Private campaign and conversion dashboard.",
};

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

const DATE_PRESETS: ReadonlyArray<{ value: DateRangePreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
];

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatInteger(value: number) {
  return value.toLocaleString("en-US");
}

function filterValue(value: string | string[] | undefined) {
  return first(value) ?? "";
}

async function loadRecentDashboardActivity(ownerId: string) {
  try {
    return await getRecentDashboardActivity(ownerId);
  } catch (error) {
    logger.error("admin.dashboard_activity_failed", {
      error: error instanceof Error ? error.message : "unknown",
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return null;
  }
}

function formatDate(value: Date, timezone: string) {
  return `${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(value)} ${timezone}`;
}

function shortId(value: string) {
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

function TokenList({ value }: { value: unknown }) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return <span>—</span>;
  const entries = Object.entries(value);
  if (entries.length === 0) return <span>—</span>;
  return <div className="flex max-w-full flex-wrap gap-1.5">{entries.map(([key, token]) => <span key={key} className="inline-flex max-w-full break-all border border-[#121212] bg-[#F0F0F0] px-1.5 py-1 font-mono text-[11px] leading-4"><strong>{key}=</strong>{String(token)}</span>)}</div>;
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const [params, user] = await Promise.all([
    searchParams ? searchParams.then((value) => value ?? {}) : Promise.resolve({} as SearchParams),
    requireCurrentUser(),
  ]);
  const dateRange = resolveDateRange(
    { range: first(params.range), from: first(params.from), to: first(params.to) },
    user.timezone,
    { defaultPreset: "today" },
  );
  const filters: DashboardFilters = {
    ownerId: user.id,
    from: dateRange.from,
    to: dateRange.to,
    campaignId: first(params.campaign),
    trafficSourceId: first(params.source),
    eventType: first(params.event),
    timezone: dateRange.timezone,
  };

  const [metrics, campaigns, trafficSources, eventRows, activity] = await Promise.all([
    getOverviewMetrics(filters),
    prisma.campaign.findMany({ where: { ownerId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true, slug: true } }),
    prisma.trafficSource.findMany({ where: { ownerId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true, type: true } }),
    prisma.conversion.findMany({ where: { click: { campaign: { ownerId: user.id } } }, distinct: ["eventType"], orderBy: { eventType: "asc" }, select: { eventType: true } }),
    loadRecentDashboardActivity(user.id),
  ]);

  const hasData = metrics.clicks > 0 || metrics.conversions > 0;
  const hasFilters = Boolean(
    first(params.range) ||
    first(params.from) ||
    first(params.to) ||
    first(params.campaign) ||
    first(params.source) ||
    first(params.event),
  );

  function presetHref(preset: DateRangePreset) {
    const query = new URLSearchParams();
    if (preset !== "today") query.set("range", preset);
    if (filters.campaignId) query.set("campaign", filters.campaignId);
    if (filters.trafficSourceId) query.set("source", filters.trafficSourceId);
    if (filters.eventType) query.set("event", filters.eventType);
    const search = query.toString();
    return `/admin/dashboard${search ? `?${search}` : ""}`;
  }

  return (
    <main className="min-h-screen bg-[#F0F0F0] text-[#121212]">
      <AdminNavigation pathname="/admin/dashboard" />
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
        <header className="flex flex-col gap-6 border-b-2 border-[#121212] pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D02020] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D02020]" href="/admin/dashboard">Trakio / private</Link>
            <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">Performance overview.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#121212]">See whether tracked traffic is converting, then inspect the latest clicks and conversion records in the same place.</p>
          </div>
          <div className="text-left text-xs text-[#121212] sm:text-right">
            <p className="font-semibold uppercase tracking-[0.16em] text-[#121212]">{dateRange.timezone}</p>
            <p className="mt-1">Live database metrics</p>
          </div>
        </header>

        <section className="mt-8 border-2 border-[#121212] bg-[#FFFFFF] p-5 sm:p-6" aria-labelledby="filters-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 id="filters-heading" className="text-sm font-semibold uppercase tracking-[0.14em]">Filter the snapshot</h2>
              <p className="mt-1 text-xs text-[#121212]">All dates use {dateRange.timezone}. Defaults to Today.</p>
            </div>
            {hasFilters ? <Link className="text-sm font-medium text-[#D02020] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D02020]" href="/admin/dashboard">Clear filters</Link> : null}
          </div>
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Date range presets">
            {DATE_PRESETS.map((preset) => {
              const active = dateRange.preset === preset.value;
              return (
                <Link
                  key={preset.value}
                  href={presetHref(preset.value)}
                  className={`border-2 border-[#121212] px-3 py-1.5 text-xs font-semibold ${active ? "bg-[#121212] text-[#FFFFFF]" : "bg-[#FFFFFF] text-[#121212] hover:bg-[#F0F0F0]"}`}
                >
                  {preset.label}
                </Link>
              );
            })}
          </div>
          <form className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5" method="get">
            <label className="text-xs font-semibold text-[#121212]">From<input className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2.5 text-sm font-normal text-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020]" type="date" name="from" defaultValue={dateRange.fromInput} /></label>
            <label className="text-xs font-semibold text-[#121212]">To<input className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2.5 text-sm font-normal text-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020]" type="date" name="to" defaultValue={dateRange.toInput} /></label>
            <label className="text-xs font-semibold text-[#121212]">Campaign<select className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2.5 text-sm font-normal text-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020]" name="campaign" defaultValue={filterValue(params.campaign)}><option value="">All campaigns</option>{campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#121212]">Traffic source<select className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2.5 text-sm font-normal text-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020]" name="source" defaultValue={filterValue(params.source)}><option value="">All sources</option>{trafficSources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#121212]">Event type<select className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2.5 text-sm font-normal text-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020]" name="event" defaultValue={filterValue(params.event)}><option value="">All events</option>{eventRows.map((row) => <option key={row.eventType} value={row.eventType}>{row.eventType}</option>)}</select></label>
            <div className="sm:col-span-2 lg:col-span-5"><button className="border-2 border-[#121212] bg-[#121212] px-5 py-2.5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020]" type="submit">Apply filters</button></div>
          </form>
        </section>

        <section className="mt-8 grid gap-px border-x-2 border-b-2 border-[#121212] bg-[#121212] sm:grid-cols-3" aria-label="Dashboard metrics">
          <Metric label="Visits" value={formatInteger(metrics.clicks)} />
          <Metric label="Conversions" value={formatInteger(metrics.conversions)} />
          <Metric label="Conversion rate" value={metrics.conversionRate === null ? "Unavailable" : `${(metrics.conversionRate * 100).toFixed(2)}%`} />
        </section>

        {!hasData ? (
          <section className="mt-10 border-2 border-dashed border-[#121212] bg-[#FFFFFF] px-6 py-10" role="status">
            <h2 className="text-lg font-semibold">{hasFilters || dateRange.preset !== "all" ? "No records match these filters." : "No tracking activity yet."}</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#121212]">{hasFilters || dateRange.preset !== "all" ? "Try a wider date range or clear one of the filters." : "Send a test click through an active campaign, then complete a controlled conversion. The metrics will appear here from the persisted records."}</p>
          </section>
        ) : (
          <Activity activity={activity} timezone={dateRange.timezone} />
        )}
      </div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="bg-[#FFFFFF] px-5 py-5 sm:px-6"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#121212]">{label}</p><p className="mt-3 text-2xl font-semibold tracking-[-0.04em] sm:text-3xl">{value}</p></div>;
}

function Activity({ activity, timezone }: { activity: Awaited<ReturnType<typeof getRecentDashboardActivity>> | null; timezone: string }) {
  if (!activity || (activity.recentClicks.length === 0 && activity.recentConversions.length === 0)) {
    return <section className="mt-10 border-2 border-dashed border-[#121212] bg-[#FFFFFF] px-6 py-10"><h2 className="text-lg font-semibold">No recent activity to inspect.</h2><p className="mt-2 max-w-xl text-sm leading-6">Send a test visit through an active campaign, then complete a controlled conversion. The latest records will appear here.</p></section>;
  }

  return <div className="mt-10 grid gap-10"><ActivityTable title="Recent visits" description="The tracker records these before redirecting the visitor." headers={["Campaign", "Visit ID", "Captured", "Tokens"]}>{activity.recentClicks.map((click) => <tr key={click.clickId} className="border-t-2 border-[#121212] align-top"><td className="px-3 py-4 font-medium">{click.campaign.name}</td><td className="px-3 py-4 font-mono text-xs">{shortId(click.clickId)}</td><td className="whitespace-nowrap px-3 py-4 text-xs">{formatDate(click.clickedAt, timezone)}</td><td className="px-3 py-4 text-xs leading-5"><TokenList value={click.trackingTokens} /></td></tr>)}</ActivityTable><ActivityTable title="Recent conversions" description="Each row ties a conversion event back to the campaign that received it." headers={["Event", "Campaign", "Received"]}>{activity.recentConversions.map((conversion) => <tr key={conversion.id} className="border-t-2 border-[#121212] align-top"><td className="px-3 py-4"><p className="font-medium">{conversion.eventType}</p><p className="mt-1 font-mono text-[11px]">{shortId(conversion.eventId)}</p></td><td className="px-3 py-4 text-sm">{conversion.click.campaign.name}</td><td className="whitespace-nowrap px-3 py-4 text-xs">{formatDate(conversion.receivedAt, timezone)}</td></tr>)}</ActivityTable></div>;
}

function ActivityTable({ title, description, headers, children }: { title: string; description: string; headers: string[]; children: React.ReactNode }) {
  return <section className="min-w-0"><div className="mb-4"><h2 className="text-xl font-semibold tracking-[-0.02em]">{title}</h2><p className="mt-1 text-sm">{description}</p></div><div className="overflow-x-auto border-2 border-[#121212] bg-[#FFFFFF]"><table className="w-full min-w-[620px] border-collapse text-left text-sm"><thead className="bg-[#E0E0E0] text-xs uppercase tracking-[0.1em]"><tr>{headers.map((header) => <th key={header} className="px-3 py-3 font-semibold">{header}</th>)}</tr></thead><tbody>{children}</tbody></table></div></section>;
}
