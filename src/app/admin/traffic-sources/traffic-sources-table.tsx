"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import TrafficSourceForm from "./traffic-source-form";
import type { CustomConversionColumn } from "@/lib/admin/custom-conversion-metrics";

export type TrafficSourceRow = {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
  configuration: Record<string, unknown>;
  visits: number;
  conversions: number;
  customConversionCounts: Record<string, number>;
};

type Props = { rows: TrafficSourceRow[]; customConversions: CustomConversionColumn[] };

function formatCvr(visits: number, conversions: number) {
  return visits > 0 ? `${((conversions / visits) * 100).toFixed(2)}%` : "—";
}

export default function TrafficSourcesTable({ rows, customConversions }: Props) {
  const router = useRouter();
  const [modal, setModal] = useState<{ action: "edit" | "duplicate"; row: TrafficSourceRow } | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "paused">("all");

  useEffect(() => {
    if (!modal) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setModal(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal]);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch = !term || row.name.toLowerCase().includes(term);
      const matchesStatus = status === "all" || (status === "active" ? row.enabled : !row.enabled);
      return matchesSearch && matchesStatus;
    });
  }, [rows, search, status]);

  const totalVisits = filteredRows.reduce((sum, row) => sum + row.visits, 0);
  const totalConversions = filteredRows.reduce((sum, row) => sum + row.conversions, 0);

  async function toggleEnabled(row: TrafficSourceRow) {
    setTogglingId(row.id);
    setToggleError(null);
    const configuration =
      row.type === "meta" &&
      row.configuration.hasAccessToken === true &&
      typeof row.configuration.accessToken !== "string"
        ? { ...row.configuration, accessToken: "[redacted]" }
        : row.configuration;
    try {
      const response = await fetch(`/api/admin/traffic-sources/${row.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          name: row.name,
          type: row.type,
          enabled: !row.enabled,
          configuration,
        }),
      });
      const body = await response.json().catch(() => ({})) as { error?: { message?: string } };
      if (!response.ok) {
        throw new Error(body.error?.message ?? `Unable to ${row.enabled ? "pause" : "enable"} traffic source.`);
      }
      router.refresh();
    } catch (caught) {
      setToggleError(caught instanceof Error ? caught.message : "Unable to update traffic source status.");
    } finally {
      setTogglingId(null);
    }
  }

  return <>
    {toggleError ? (
      <div role="alert" className="mt-6 border-2 border-[#D02020] bg-white px-4 py-3 text-sm text-[#D02020]">
        {toggleError}
      </div>
    ) : null}

    <section className="mt-6 border-2 border-[#121212] bg-white" aria-label="Traffic source workspace">
      <div className="border-b-2 border-[#121212] bg-[#E0E0E0] px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em]">Traffic source performance</p>
            <p className="mt-1 text-sm text-[#3e4855]">Filter by name or status, or manage sources directly from each row.</p>
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#121212]">
            Showing {filteredRows.length} of {rows.length}
          </p>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(220px,1fr)_160px]">
          <label className="sr-only" htmlFor="traffic-source-search">Search traffic sources</label>
          <input
            id="traffic-source-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name"
            className="border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#1040C0]"
          />
          <label className="sr-only" htmlFor="traffic-source-status">Filter by status</label>
          <select
            id="traffic-source-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
            className="border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#1040C0]"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="paused">Paused only</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm" style={{ minWidth: `${1040 + customConversions.length * 120}px` }}>
          <caption className="sr-only">Traffic source performance</caption>
          <thead className="bg-[#121212] text-xs uppercase tracking-[0.1em] text-white">
            <tr>
              <th className="px-4 py-3 font-semibold">Traffic source</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Visits</th>
              <th className="px-4 py-3 text-right font-semibold">Conversions</th>
              <th className="px-4 py-3 text-right font-semibold">CVR</th>
              {customConversions.map((conversion) => (
                <th key={conversion.id} className="px-4 py-3 text-right font-semibold">{conversion.name}</th>
              ))}
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={6 + customConversions.length} className="px-4 py-12 text-center text-sm text-[#121212]">
                  {rows.length === 0 ? "No traffic sources configured yet." : "No traffic sources match these filters."}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const isToggling = togglingId === row.id;
                return (
                  <tr key={row.id} className="border-t border-[#D4D4D4] bg-white hover:bg-[#FFF5CC]">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#121212]">{row.name}</p>
                      <p className="mt-0.5 text-[11px] uppercase tracking-[0.08em] text-[#3e4855]">{row.type}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex border border-[#121212] px-2 py-0.5 text-xs font-semibold ${row.enabled ? "bg-[#F0C020] text-[#121212]" : "bg-[#E0E0E0] text-[#121212]"}`}>
                        {row.enabled ? "Active" : "Paused"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">{row.visits.toLocaleString()}</td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums">{row.conversions.toLocaleString()}</td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatCvr(row.visits, row.conversions)}</td>
                    {customConversions.map((conversion) => (
                      <td key={conversion.id} className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {(row.customConversionCounts[conversion.id] ?? 0).toLocaleString()}
                      </td>
                    ))}
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => { setToggleError(null); setModal({ action: "edit", row }); }}
                          className="border-2 border-[#121212] bg-white px-2.5 py-1 text-xs font-semibold text-[#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={togglingId !== null}
                          onClick={() => void toggleEnabled(row)}
                          className="border-2 border-[#121212] bg-white px-2.5 py-1 text-xs font-semibold text-[#121212] hover:bg-[#F0C020] disabled:cursor-wait disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                        >
                          {isToggling ? "Updating…" : row.enabled ? "Pause" : "Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setToggleError(null); setModal({ action: "duplicate", row }); }}
                          className="border-2 border-[#121212] bg-white px-2.5 py-1 text-xs font-semibold text-[#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                        >
                          Duplicate
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot className="border-t-2 border-[#121212] bg-[#F0F0F0] text-sm font-semibold text-[#121212]">
            <tr>
              <td className="px-4 py-3">
                Total ({filteredRows.length} {filteredRows.length === 1 ? "source" : "sources"})
              </td>
              <td className="px-4 py-3" />
              <td className="px-4 py-3 text-right font-mono tabular-nums">{totalVisits.toLocaleString()}</td>
              <td className="px-4 py-3 text-right font-mono tabular-nums">{totalConversions.toLocaleString()}</td>
              <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCvr(totalVisits, totalConversions)}</td>
              {customConversions.map((conversion) => (
                <td key={conversion.id} className="px-4 py-3 text-right font-mono tabular-nums">
                  {filteredRows.reduce((sum, row) => sum + (row.customConversionCounts[conversion.id] ?? 0), 0).toLocaleString()}
                </td>
              ))}
              <td className="px-4 py-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>

    {modal ? (
      <div
        className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-[#121212]/45 p-3 sm:p-8"
        role="presentation"
        onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}
      >
        <section role="dialog" aria-modal="true" aria-labelledby="traffic-source-action-title" className="my-4 w-full max-w-[900px] border-2 border-[#121212] bg-white shadow-[6px_6px_0_#121212] sm:my-8">
          <header className="flex items-center justify-between border-b-2 border-[#121212] px-5 py-4 sm:px-7">
            <h2 id="traffic-source-action-title" className="text-xl font-semibold text-[#121212] sm:text-2xl">
              {modal.action === "edit" ? "Edit traffic source" : "Duplicate traffic source"}
            </h2>
            <button
              type="button"
              onClick={() => setModal(null)}
              aria-label="Close traffic source dialog"
              className="border-2 border-[#121212] px-2 text-xl leading-7 text-[#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
            >
              ×
            </button>
          </header>
          <div className="px-5 py-7 sm:px-7">
            <TrafficSourceForm
              source={modal.row}
              duplicate={modal.action === "duplicate"}
              onCreated={() => { setModal(null); router.refresh(); }}
            />
          </div>
        </section>
      </div>
    ) : null}
  </>;
}
