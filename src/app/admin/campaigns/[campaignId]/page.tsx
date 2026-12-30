import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

import { getCampaignDetail } from "@/lib/admin/campaign-views";
import { getCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange } from "@/lib/date-range";
import DateRangeBar from "@/app/admin/components/date-range-bar";
import StatusControl from "./status-control";
import SetupModalTrigger from "./setup-modal-trigger";
import CampaignSetupContent from "./setup/setup-content";
import VisitsTable from "./visits-table";

export const metadata: Metadata = { title: "Campaign detail | Trakio", description: "Private campaign detail." };
export const dynamic = "force-dynamic";

function shortId(value: string) { return `${value.slice(0, 8)}…${value.slice(-6)}`; }
function statusClass(status: string) { return status === "active" || status === "delivered" ? "bg-[#F0C020] text-[#121212]" : status.includes("failed") ? "bg-[#F0F0F0] text-[#D02020]" : "bg-[#E0E0E0] text-[#121212]"; }

export default async function CampaignDetailPage({ params, searchParams }: { params: Promise<{ campaignId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ campaignId }, input, user] = await Promise.all([params, searchParams, getCurrentUser()]);
  if (!user) redirect(`/auth/sign-in?next=${encodeURIComponent(`/admin/campaigns/${campaignId}`)}`);
  if (user.accountStatus !== "active") redirect("/admin/subscribe");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) if (typeof value === "string") query.set(key, value);
  const dateRange = resolveDateRange(
    { range: query.get("range"), from: query.get("from"), to: query.get("to") },
    user.timezone,
    { defaultPreset: "today" },
  );
  const eventType = query.get("eventType")?.trim().slice(0, 100) || undefined;
  const requestedVisitsPage = Number(query.get("page"));
  const visitsPage = Number.isSafeInteger(requestedVisitsPage) && requestedVisitsPage > 0 ? requestedVisitsPage : 1;
  let detail = null;
  try {
    detail = await getCampaignDetail(
      campaignId,
      {
        ownerId: user.id,
        from: dateRange.from,
        to: dateRange.to,
        eventType,
        timezone: dateRange.timezone,
      },
      { visitsPage, includeSetup: true },
    );
  } catch {
    detail = null;
  }

  if (!detail || !detail.setupCampaign) {
    return (
      <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-2xl border-2 border-[#D02020] bg-[#FFFFFF] px-6 py-8">
          <Link href="/admin/campaigns" className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D02020] hover:underline">← Campaigns</Link>
          <h1 className="mt-5 text-2xl font-semibold">Campaign detail unavailable.</h1>
          <p className="mt-3 text-sm leading-6 text-[#121212]">This campaign may not exist, or its data could not be loaded. Try again or return to the campaign list.</p>
        </div>
      </main>
    );
  }

  const basePath = `/admin/campaigns/${encodeURIComponent(campaignId)}`;
  const visitRangeStart = detail.visitPagination.total === 0 ? 0 : (detail.visitPagination.page - 1) * detail.visitPagination.pageSize + 1;
  const visitRangeEnd = Math.min(detail.visitPagination.page * detail.visitPagination.pageSize, detail.visitPagination.total);
  const dailyRows = [...detail.dailyMetrics].reverse();
  const landedClicks = detail.metrics.landedClicks ?? 0;
  const showLandingMetrics = landedClicks > 0 || detail.setupCampaign.trackingMode === "direct";
  const formatDropOff = (clicks: number, landed: number) =>
    clicks > 0 ? `${(((clicks - landed) / clicks) * 100).toFixed(1)}%` : "—";

  function visitsPageHref(page: number) {
    const nextQuery = new URLSearchParams(query);
    if (page <= 1) nextQuery.delete("page");
    else nextQuery.set("page", String(page));
    const search = nextQuery.toString();
    return `${basePath}${search ? `?${search}` : ""}`;
  }

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <header className="flex flex-col gap-5 border-b-2 border-[#121212] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/admin/campaigns" className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D02020] hover:underline">← Campaigns</Link>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">{detail.campaign.name}</h1>
          <p className="mt-2 font-mono text-sm text-[#121212]">{detail.campaign.slug}</p>
        </div>
        <div className="flex flex-col items-start gap-3 text-left sm:items-end sm:text-right">
          <span className={`inline-flex px-2 py-1 text-xs font-semibold capitalize ${statusClass(detail.campaign.status)}`}>{detail.campaign.status}</span>
          <p className="text-sm">{detail.campaign.trafficSourceName ?? "No traffic source"}</p>
          <StatusControl campaignId={detail.campaign.id} status={detail.campaign.status} />
          <SetupModalTrigger><CampaignSetupContent campaign={detail.setupCampaign} /></SetupModalTrigger>
        </div>
      </header>

      <section
        className={`mt-8 grid gap-px border-2 border-[#121212] bg-[#121212] ${showLandingMetrics ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-3"}`}
        aria-label="Campaign metrics"
      >
        <Metric label="Visits" value={detail.metrics.clicks.toLocaleString()} />
        {showLandingMetrics ? <Metric label="Landed (Page Views)" value={landedClicks.toLocaleString()} /> : null}
        {showLandingMetrics ? <Metric label="Drop-off %" value={formatDropOff(detail.metrics.clicks, landedClicks)} /> : null}
        <Metric label="Conversions" value={detail.metrics.conversions.toLocaleString()} />
        <Metric label="Rate" value={detail.metrics.conversionRate === null ? "—" : `${(detail.metrics.conversionRate * 100).toFixed(2)}%`} />
      </section>

      <div className="mt-6 space-y-4">
        <DateRangeBar
          basePath={basePath}
          activePreset={dateRange.preset}
          fromInput={dateRange.fromInput}
          toInput={dateRange.toInput}
          timezone={dateRange.timezone}
          preservedParams={{ eventType }}
        />
        <form method="get" action={basePath} className="flex flex-col gap-3 border-2 border-[#121212] bg-[#FFFFFF] p-4 sm:flex-row sm:items-end">
          {dateRange.preset === "custom" ? (
            <>
              {dateRange.fromInput ? <input type="hidden" name="from" value={dateRange.fromInput} /> : null}
              {dateRange.toInput ? <input type="hidden" name="to" value={dateRange.toInput} /> : null}
            </>
          ) : dateRange.preset !== "today" ? (
            <input type="hidden" name="range" value={dateRange.preset} />
          ) : null}
          <label className="text-xs font-semibold uppercase tracking-[0.12em] text-[#121212]">Event<input name="eventType" defaultValue={eventType ?? ""} placeholder="purchase" className="mt-2 block border-2 border-[#121212] bg-white px-3 py-2 text-sm" /></label>
          <button type="submit" className="border-2 border-[#121212] bg-[#121212] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D02020]">Filter event</button>
          {eventType ? <Link href={dateRange.preset === "today" ? basePath : dateRange.preset === "custom" ? `${basePath}?${new URLSearchParams({ ...(dateRange.fromInput ? { from: dateRange.fromInput } : {}), ...(dateRange.toInput ? { to: dateRange.toInput } : {}) }).toString()}` : `${basePath}?range=${dateRange.preset}`} className="py-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#D02020] hover:underline">Clear event</Link> : null}
        </form>
      </div>

      <div className="mt-10 grid gap-10">
        <section className="min-w-0" aria-labelledby="daily-performance-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="daily-performance-title" className="text-xl font-semibold">Daily performance</h2>
            <p className="text-xs text-[#3e4855]">Grouped by day in {dateRange.timezone}</p>
          </div>
          <div className="mt-4 overflow-x-auto border-2 border-[#121212] bg-[#FFFFFF]">
            {dailyRows.length === 0 ? (
              <p className="px-4 py-8 text-sm text-[#3e4855]">No daily activity recorded in this date range.</p>
            ) : (
              <table className="w-full min-w-[460px] border-collapse text-left text-sm">
                <thead className="bg-[#121212] text-xs uppercase tracking-[0.1em] text-white">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 text-right font-semibold">Visits</th>
                    {showLandingMetrics ? <th className="px-4 py-3 text-right font-semibold">Landed</th> : null}
                    {showLandingMetrics ? <th className="px-4 py-3 text-right font-semibold">Drop-off %</th> : null}
                    <th className="px-4 py-3 text-right font-semibold">Conversions</th>
                    <th className="px-4 py-3 text-right font-semibold">CVR</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyRows.map((row) => {
                    const rowLanded = row.landedClicks ?? 0;
                    return (
                      <tr key={row.date} className="border-t border-[#D4D4D4] hover:bg-[#FFF5CC]">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium">{row.date}</td>
                        <td className="px-4 py-3 text-right font-mono">{row.clicks.toLocaleString()}</td>
                        {showLandingMetrics ? <td className="px-4 py-3 text-right font-mono">{rowLanded.toLocaleString()}</td> : null}
                        {showLandingMetrics ? <td className="px-4 py-3 text-right font-mono">{formatDropOff(row.clicks, rowLanded)}</td> : null}
                        <td className="px-4 py-3 text-right font-mono">{row.conversions.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right font-mono">{row.conversionRate === null ? "—" : `${(row.conversionRate * 100).toFixed(2)}%`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section className="min-w-0" aria-labelledby="recent-visits-title">
          <h2 id="recent-visits-title" className="text-xl font-semibold">Recent visits</h2>
          <VisitsTable visits={detail.recentClicks.map((click) => ({
            clickId: click.clickId,
            clickedAt: click.clickedAt,
            trackingTokens: click.trackingTokens,
            capturedLabel: `${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: dateRange.timezone }).format(click.clickedAt)} ${dateRange.timezone}`,
          }))} />
          <div className="mt-3 flex flex-col gap-3 border-2 border-[#121212] bg-[#FFFFFF] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#333333]">Showing {visitRangeStart}–{visitRangeEnd} of {detail.visitPagination.total.toLocaleString()} visits</p>
            <nav className="flex items-center gap-2" aria-label="Visit pages">
              {detail.visitPagination.page > 1 ? <Link rel="prev" href={visitsPageHref(detail.visitPagination.page - 1)} className="border-2 border-[#121212] px-3 py-2 text-xs font-semibold hover:bg-[#F0F0F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1744C8]">Previous</Link> : <span aria-disabled="true" className="border-2 border-[#D0D0D0] px-3 py-2 text-xs font-semibold text-[#666666]">Previous</span>}
              <span className="px-2 text-xs" aria-live="polite">Page {detail.visitPagination.page} of {detail.visitPagination.pageCount}</span>
              {detail.visitPagination.page < detail.visitPagination.pageCount ? <Link rel="next" href={visitsPageHref(detail.visitPagination.page + 1)} className="border-2 border-[#121212] px-3 py-2 text-xs font-semibold hover:bg-[#F0F0F0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1744C8]">Next</Link> : <span aria-disabled="true" className="border-2 border-[#D0D0D0] px-3 py-2 text-xs font-semibold text-[#666666]">Next</span>}
            </nav>
          </div>
        </section>

        <ActivityTable title="Recent conversions" headers={["Event", "Occurred"]}>
          {detail.recentConversions.length === 0 ? (
            <tr><td colSpan={2} className="px-4 py-8 text-sm text-[#3e4855]">No conversions recorded in this date range.</td></tr>
          ) : detail.recentConversions.map((conversion) => (
            <tr key={conversion.id} className="border-t border-[#D4D4D4] hover:bg-[#FFF5CC]">
              <td className="px-4 py-3"><span className="font-medium">{conversion.eventType}</span><span className="mt-1 block font-mono text-[11px] text-[#121212]">{shortId(conversion.eventId)}</span></td>
              <td className="whitespace-nowrap px-4 py-3 text-xs text-[#121212]">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: dateRange.timezone }).format(conversion.occurredAt)} {dateRange.timezone}</td>
            </tr>
          ))}
        </ActivityTable>
      </div>
    </main>
  );
}

function Metric({ label, value, tone = "normal" }: { label: string; value: string; tone?: "normal" | "alert" }) { return <div className="bg-[#FFFFFF] px-5 py-5"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#121212]">{label}</p><p className={`mt-3 text-2xl font-semibold tracking-[-0.04em] ${tone === "alert" ? "text-[#D02020]" : "text-[#121212]"}`}>{value}</p></div>; }
function ActivityTable({ title, headers, children }: { title: string; headers: string[]; children: React.ReactNode }) { return <section className="min-w-0"><h2 className="text-xl font-semibold">{title}</h2><div className="mt-4 overflow-x-auto border-2 border-[#121212] bg-[#FFFFFF]"><table className="w-full min-w-[520px] border-collapse text-left text-sm"><thead className="bg-[#121212] text-xs uppercase tracking-[0.1em] text-white"><tr>{headers.map((header) => <th key={header} className="px-4 py-3 font-semibold">{header}</th>)}</tr></thead><tbody>{children}</tbody></table></div></section>; }
