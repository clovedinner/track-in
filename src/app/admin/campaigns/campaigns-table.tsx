"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import CampaignForm from "./new/campaign-form";
import type { CampaignListRow } from "@/lib/admin/campaign-views";
import type { CustomConversionColumn } from "@/lib/admin/custom-conversion-metrics";

type OpenMenu = {
  row: CampaignListRow;
  top: number;
  right: number;
  openUpward: boolean;
};

function statusClass(status: string) {
  if (status === "active") return "bg-[#F0C020] text-[#121212]";
  if (status === "archived") return "border border-[#D4D4D4] bg-[#F4F4F4] text-[#545454]";
  return "bg-[#E0E0E0] text-[#121212]";
}

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "-").slice(0, 90) || `campaign-copy-${Date.now()}`;
}

function formatCvr(clicks: number, conversions: number) {
  return clicks > 0 ? `${((conversions / clicks) * 100).toFixed(2)}%` : "—";
}

function formatShortDate(value: Date | string, timezone: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: timezone }).format(new Date(value));
}

export default function CampaignsTable({ rows, timezone, customConversions }: { rows: CampaignListRow[]; timezone: string; customConversions: CustomConversionColumn[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<CampaignListRow | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenMenu(null);
    }
    function handleMouseDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) return;
      if (target instanceof HTMLElement && target.closest("[data-campaign-menu-trigger]")) return;
      setOpenMenu(null);
    }
    function handleViewportChange() {
      setOpenMenu(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [openMenu]);

  function toggleMenu(row: CampaignListRow, trigger: HTMLButtonElement) {
    if (openMenu?.row.id === row.id) {
      setOpenMenu(null);
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const estimatedMenuHeight = 200;
    const openUpward = rect.bottom + estimatedMenuHeight > window.innerHeight && rect.top > estimatedMenuHeight;
    setOpenMenu({
      row,
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUpward,
    });
  }

  async function updateStatus(row: CampaignListRow, nextStatus: "active" | "paused" | "archived") {
    if (nextStatus === "archived") {
      const confirmed = window.confirm(`Archive "${row.name}"? Its tracking link will stop redirecting.`);
      if (!confirmed) return;
    }
    setOpenMenu(null);
    setBusyId(row.id);
    setError(null);
    try {
      const response = await fetch(`/api/admin/campaigns/${row.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Unable to update campaign status.");
      router.refresh();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Unable to update campaign status.");
    } finally {
      setBusyId(null);
    }
  }

  async function duplicate(row: CampaignListRow) {
    setOpenMenu(null);
    setBusyId(row.id);
    setError(null);
    try {
      const response = await fetch("/api/admin/campaigns", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          name: `${row.name} copy`,
          slug: slugify(`${row.name} copy`),
          status: "active",
          trackingMode: row.trackingMode,
          destinationUrl: row.destinationUrl,
          trafficSourceId: row.trafficSourceId,
          offerId: row.offerId,
          defaultCurrency: row.defaultCurrency,
          allowedTrackingParameters: Array.isArray(row.allowedTrackingParameters) ? row.allowedTrackingParameters : [],
        }),
      });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Unable to duplicate campaign.");
      router.refresh();
    } catch (duplicateError) {
      setError(duplicateError instanceof Error ? duplicateError.message : "Unable to duplicate campaign.");
    } finally {
      setBusyId(null);
    }
  }

  return <>
    {error ? <div role="alert" className="mt-5 border-2 border-[#D02020] bg-white px-4 py-3 text-sm text-[#D02020]">{error}</div> : null}
    <section className="mt-6 overflow-x-auto border-2 border-[#121212] bg-white" aria-label="Campaign performance">
      <table
        className="w-full border-collapse text-left text-sm"
        style={customConversions.length > 0 ? { minWidth: `${780 + customConversions.length * 100}px` } : undefined}
      >
        <caption className="sr-only">Campaign performance</caption>
        <thead className="bg-[#121212] text-xs uppercase tracking-[0.09em] text-white"><tr>
          {["Campaign", "Status", "Traffic source", "Visits", "Conversions", "CVR"].map((heading) => (
            <th key={heading} className={`px-3 py-3 font-semibold ${["Visits", "Conversions", "CVR"].includes(heading) ? "text-right" : ""}`}>{heading}</th>
          ))}
          {customConversions.map((conversion) => <th key={conversion.id} className="px-3 py-3 text-right font-semibold">{conversion.name}</th>)}
          <th className="px-3 py-3 font-semibold">Created</th>
          <th className="px-3 py-3 text-right font-semibold">Actions</th>
        </tr></thead>
        <tbody>{rows.map((row) => {
          const rowBusy = busyId === row.id;
          const createdShort = formatShortDate(row.createdAt, timezone);
          return (
            <tr key={row.id} className="border-t border-[#D4D4D4] align-top hover:bg-[#FFF5CC]">
              <td className="min-w-[200px] max-w-[300px] px-3 py-3">
                <Link href={`/admin/campaigns/${row.id}`} className="font-semibold hover:text-[#D02020] hover:underline">{row.name}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="border border-[#D4D4D4] bg-[#F4F4F4] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-[#3e4855]">
                    {row.trackingMode}
                  </span>
                  <span className="truncate font-mono text-[11px] text-[#3e4855]">{row.slug}</span>
                </div>
              </td>
              <td className="whitespace-nowrap px-3 py-3"><span className={`inline-flex px-2 py-0.5 text-xs font-semibold capitalize ${statusClass(row.status)}`}>{row.status}</span></td>
              <td className="max-w-[160px] truncate px-3 py-3 text-xs" title={row.trafficSourceName ?? "Not connected"}>{row.trafficSourceName ?? "Not connected"}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono">{row.clicks.toLocaleString()}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono">{row.conversions.toLocaleString()}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right font-mono">{formatCvr(row.clicks, row.conversions)}</td>
              {customConversions.map((conversion) => <td key={conversion.id} className="whitespace-nowrap px-3 py-3 text-right font-mono">{(row.customConversionCounts[conversion.id] ?? 0).toLocaleString()}</td>)}
              <td className="whitespace-nowrap px-3 py-3 text-xs text-[#3e4855]" title={`${createdShort} (${timezone})`}>{createdShort}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right">
                <div className="inline-flex items-center justify-end gap-1.5">
                  <Link href={`/admin/campaigns/${row.id}/setup`} className="border border-[#121212] bg-white px-2.5 py-1 text-xs font-semibold text-[#121212] hover:bg-[#F0C020]">Setup</Link>
                  <button
                    type="button"
                    data-campaign-menu-trigger="true"
                    disabled={rowBusy}
                    aria-haspopup="menu"
                    aria-expanded={openMenu?.row.id === row.id}
                    aria-label={`More actions for ${row.name}`}
                    onClick={(event) => toggleMenu(row, event.currentTarget)}
                    className="inline-flex h-7 w-7 items-center justify-center border border-[#121212] bg-white text-sm font-bold leading-none text-[#121212] hover:bg-[#F0C020] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {rowBusy ? "…" : "⋯"}
                  </button>
                </div>
              </td>
            </tr>
          );
        })}</tbody>
      </table>
      {rows.length === 0 ? <div className="border-t-2 border-[#121212] px-6 py-10"><h2 className="text-lg font-semibold">No campaigns match these filters.</h2><p className="mt-2 text-sm text-[#121212]">Create a campaign or clear the search and status filters.</p></div> : null}
    </section>
    {openMenu ? (
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Actions for ${openMenu.row.name}`}
        style={{
          position: "fixed",
          top: openMenu.top,
          right: openMenu.right,
          transform: openMenu.openUpward ? "translateY(-100%)" : undefined,
        }}
        className="z-50 min-w-[168px] border-2 border-[#121212] bg-white py-1 shadow-[4px_4px_0_#121212]"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => { const target = openMenu.row; setOpenMenu(null); setError(null); setEditing(target); }}
          className="block w-full px-3 py-2 text-left text-xs font-semibold text-[#121212] hover:bg-[#FFF5CC]"
        >
          Edit
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => updateStatus(openMenu.row, openMenu.row.status === "active" ? "paused" : "active")}
          className="block w-full px-3 py-2 text-left text-xs font-semibold text-[#121212] hover:bg-[#FFF5CC]"
        >
          {openMenu.row.status === "active" ? "Pause" : "Activate"}
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => duplicate(openMenu.row)}
          className="block w-full px-3 py-2 text-left text-xs font-semibold text-[#121212] hover:bg-[#FFF5CC]"
        >
          Duplicate
        </button>
        <div className="my-1 border-t border-[#D4D4D4]" />
        {openMenu.row.status === "archived" ? (
          <button
            type="button"
            role="menuitem"
            onClick={() => updateStatus(openMenu.row, "paused")}
            className="block w-full px-3 py-2 text-left text-xs font-semibold text-[#121212] hover:bg-[#FFF5CC]"
          >
            Restore to paused
          </button>
        ) : (
          <button
            type="button"
            role="menuitem"
            onClick={() => updateStatus(openMenu.row, "archived")}
            className="block w-full px-3 py-2 text-left text-xs font-semibold text-[#D02020] hover:bg-[#FFF5CC]"
          >
            Archive
          </button>
        )}
      </div>
    ) : null}
    {editing && (
      <CampaignForm key={editing.id} edit={{
        campaign: editing,
        onClose: () => setEditing(null),
        onSaved: () => { setEditing(null); router.refresh(); },
      }} />
    )}
  </>;
}
