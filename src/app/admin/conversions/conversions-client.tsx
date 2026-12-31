"use client";

import { useMemo, useState } from "react";
import { formatMinorCurrency } from "@/lib/currency";
import type { ResolvedDateRangePreset } from "@/lib/date-range";

type Conversion = Awaited<ReturnType<typeof import("@/lib/admin/conversions").getConversionWorkspace>>[number];
type Option = { id: string; name: string };
type Props = {
  initialConversions: Conversion[];
  campaigns: Option[];
  trafficSources: Option[];
  eventTypes: string[];
  initialFilters: Record<string, string | string[] | undefined>;
  activePreset?: ResolvedDateRangePreset;
  timezone: string;
};
function shortId(value: string) { return value.length > 18 ? `${value.slice(0, 9)}…${value.slice(-7)}` : value; }
function statusClass(status: string) { if (status === "delivered") return "bg-[#F0C020]"; if (status.includes("failed")) return "bg-[#F0F0F0] text-[#8b3d23]"; return "bg-white"; }
function tokenRows(tokens: Record<string, unknown>) { return Object.entries(tokens); }

export default function ConversionsClient({ initialConversions, campaigns, trafficSources, eventTypes, initialFilters, activePreset, timezone }: Props) {
  const formatDate = (value: Date | string) => `${new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(value))} ${timezone}`;
  const [selectedId, setSelectedId] = useState<string | null>(initialConversions[0]?.id ?? null);
  const selected = useMemo(() => initialConversions.find((row) => row.id === selectedId) ?? null, [initialConversions, selectedId]);
  const value = (key: string) => { const raw = initialFilters[key]; return Array.isArray(raw) ? raw[0] ?? "" : raw ?? ""; };
  const fromValue = value("from");
  const toValue = value("to");
  return <>
    <form method="get" action="/admin/conversions" className="mt-4 grid gap-3 border-2 border-[#121212] bg-white p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] lg:items-end">
      {activePreset === "custom" ? (
        <>
          {fromValue ? <input type="hidden" name="from" value={fromValue} /> : null}
          {toValue ? <input type="hidden" name="to" value={toValue} /> : null}
        </>
      ) : activePreset && activePreset !== "today" ? (
        <input type="hidden" name="range" value={activePreset} />
      ) : null}
      <label className="text-xs font-semibold uppercase tracking-[0.12em]">Campaign<select name="campaign" defaultValue={value("campaign")} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm"><option value="">All campaigns</option>{campaigns.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
      <label className="text-xs font-semibold uppercase tracking-[0.12em]">Traffic source<select name="source" defaultValue={value("source")} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm"><option value="">All sources</option>{trafficSources.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
      <label className="text-xs font-semibold uppercase tracking-[0.12em]">Event<select name="event" defaultValue={value("event")} className="mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm"><option value="">All events</option>{eventTypes.map((event) => <option key={event} value={event}>{event}</option>)}</select></label>
      <label className="text-xs font-semibold uppercase tracking-[0.12em]">Search<input name="q" defaultValue={value("q")} placeholder="Visit ID or campaign" className="mt-2 block w-full border-2 border-[#121212] px-3 py-2 text-sm" /></label>
      <button type="submit" className="border-2 border-[#121212] bg-[#121212] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D02020]">Apply filters</button>
    </form>
    <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="min-w-0 border-2 border-[#121212] bg-white">
        <div className="flex items-center justify-between border-b-2 border-[#121212] bg-[#E0E0E0] px-4 py-3">
          <div>
            <h2 className="text-lg font-semibold">Conversion events</h2>
            <p className="mt-1 text-xs">{initialConversions.length.toLocaleString()} records shown</p>
          </div>
        </div>
        {initialConversions.length === 0 ? <p className="px-5 py-12 text-sm">No conversions match these filters.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead className="bg-[#121212] text-xs uppercase tracking-[0.1em] text-white">
                <tr>{["Received", "Visit", "Visit ID", "Event", "Campaign", "Offer", "Traffic source", "Delivery"].map((heading) => <th key={heading} className="px-3 py-3 font-semibold">{heading}</th>)}</tr>
              </thead>
              <tbody>
                {initialConversions.map((conversion) => (
                  <tr key={conversion.id} onClick={() => setSelectedId(conversion.id)} className={`cursor-pointer border-t border-[#D4D4D4] align-top ${selectedId === conversion.id ? "bg-[#F0C020]" : "hover:bg-[#FFF5CC]"}`}>
                    <td className="whitespace-nowrap px-3 py-4 text-xs">{formatDate(conversion.receivedAt)}</td>
                    <td className="whitespace-nowrap px-3 py-4 text-xs">{formatDate(conversion.click.clickedAt)}</td>
                    <td className="px-3 py-4 font-mono text-xs" title={conversion.click.clickId}>{shortId(conversion.click.clickId)}</td>
                    <td className="px-3 py-4"><p className="font-semibold capitalize">{conversion.eventType}</p><p className="mt-1 font-mono text-[11px]">{shortId(conversion.eventId)}</p></td>
                    <td className="px-3 py-4 font-medium">{conversion.click.campaign.name}</td>
                    <td className="px-3 py-4 text-xs">{conversion.click.campaign.offer?.name ?? "—"}</td>
                    <td className="px-3 py-4 text-xs">{conversion.click.trafficSource?.name ?? "—"}</td>
                    <td className="px-3 py-4 text-xs">{conversion.outboundPostbacks.length === 0 ? <span>Not queued</span> : conversion.outboundPostbacks.map((postback) => <span key={postback.id} className={`mb-1 mr-1 inline-flex border border-[#121212] px-1.5 py-1 capitalize ${statusClass(postback.status)}`}>{postback.status.replaceAll("_", " ")}</span>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selected ? (
        <aside className="self-start border-2 border-[#121212] bg-white" aria-label="Conversion details">
          <div className="flex items-start justify-between border-b-2 border-[#121212] bg-[#E0E0E0] px-4 py-4">
            <div><p className="text-xs font-semibold uppercase tracking-[0.14em]">Conversion details</p><h2 className="mt-1 text-xl font-semibold capitalize">{selected.eventType}</h2></div>
            <button type="button" onClick={() => setSelectedId(null)} className="border-2 border-[#121212] px-2 py-1 text-sm hover:bg-[#F0C020]" aria-label="Close conversion details">×</button>
          </div>
          <div className="space-y-5 p-4 text-sm">
            <Detail label="Event ID" value={selected.eventId} mono />
            <Detail label="Source" value={selected.source} />
            <Detail label="Occurred" value={formatDate(selected.occurredAt)} />
            <Detail label="Received" value={formatDate(selected.receivedAt)} />
            <Detail label="Value" value={formatMinorCurrency(selected.valueMinor, selected.currency)} mono />
            <Detail label="Visit ID" value={selected.click.clickId} mono />
            <Detail label="Campaign" value={selected.click.campaign.name} />
            <Detail label="Offer" value={selected.click.campaign.offer?.name ?? "—"} />
            <Detail label="Traffic source" value={selected.click.trafficSource?.name ?? "—"} />
            <Detail label="IP" value={selected.click.ipAddress ?? "—"} mono />
            <Detail label="User agent" value={selected.click.userAgent ?? "—"} />
            <Detail label="Referrer" value={selected.click.referrer ?? "—"} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#3e4855]">Captured parameters</p>
              <div className="mt-2 space-y-2">{tokenRows(selected.trackingTokens).length === 0 ? <p>—</p> : tokenRows(selected.trackingTokens).map(([key, token]) => <div key={key} className="border-2 border-[#121212] bg-[#F0F0F0] p-2 font-mono text-xs break-all"><strong>{key}=</strong>{String(token)}</div>)}</div>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#3e4855]">Outbound delivery</p>
              {selected.outboundPostbacks.length === 0 ? <p className="mt-2">No delivery queued.</p> : selected.outboundPostbacks.map((postback) => <div key={postback.id} className="mt-2 border-2 border-[#121212] p-2 text-xs"><p className="font-semibold capitalize">{postback.status.replaceAll("_", " ")}</p><p className="mt-1">Attempts: {postback.attemptCount}</p><p className="mt-1 break-words">{postback.lastError ?? postback.lastResponseSummary ?? (postback.lastResponseStatus ? `HTTP ${postback.lastResponseStatus}` : "No diagnostic recorded.")}</p></div>)}
            </div>
          </div>
        </aside>
      ) : (
        <aside className="self-start border-2 border-dashed border-[#121212] bg-white p-5 text-sm">Select a conversion row to inspect its full details.</aside>
      )}
    </div>
  </>;
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) { return <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#3e4855]">{label}</p><p className={`mt-1 break-words ${mono ? "font-mono text-xs" : ""}`}>{value}</p></div>; }
