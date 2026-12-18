"use client";

import { FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { CustomConversionColumn } from "@/lib/admin/custom-conversion-metrics";

type Offer = {
  id: string;
  name: string;
  offerUrl: string | null;
  createdAt?: string;
  visits: number;
  conversions: number;
  errors: number;
  customConversionCounts: Record<string, number>;
};

type OffersClientProps = {
  initialOffers?: Offer[];
  initialCustomConversions?: CustomConversionColumn[];
  queryString?: string;
  dateRangeBar?: ReactNode;
};

const field = "mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2.5 text-sm text-[#121212] outline-none transition focus:border-[#1040C0] focus:ring-2 focus:ring-[#1040C0]/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]";
const label = "text-xs font-semibold text-[#3e4855]";
const tokenTemplates = ["{clickid}", "{campaign.id}", "{externalid}", "{var1}", "{traffic.source.id}", "{offer.id}", "{flow.id}"];

function compactUrl(url: string | null) {
  return url ? url.replace(/^https?:\/\//, "").replace(/\/$/, "") : "Not configured";
}

function formatCvr(visits: number, conversions: number) {
  return visits > 0 ? `${((conversions / visits) * 100).toFixed(2)}%` : "—";
}

export default function OffersClient({
  initialOffers,
  initialCustomConversions,
  queryString,
  dateRangeBar,
}: OffersClientProps = {}) {
  const hasInitialData = initialOffers !== undefined;
  const offersUrl = queryString ? `/api/admin/offers?${queryString}` : "/api/admin/offers";
  const [offers, setOffers] = useState<Offer[]>(initialOffers ?? []);
  const [customConversions, setCustomConversions] = useState<CustomConversionColumn[]>(initialCustomConversions ?? []);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(!hasInitialData);
  const [open, setOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null);
  const [search, setSearch] = useState("");
  const urlRef = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    try {
      const response = await fetch(offersUrl, { headers: { accept: "application/json" } });
      const body = await response.json() as { offers?: Offer[]; customConversions?: CustomConversionColumn[]; error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Offers could not be loaded.");
      setOffers(body.offers ?? []);
      setCustomConversions(body.customConversions ?? []);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Offers could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (hasInitialData) return;
    let cancelled = false;
    fetch(offersUrl, { headers: { accept: "application/json" } })
      .then(async (response) => {
        const body = await response.json() as { offers?: Offer[]; customConversions?: CustomConversionColumn[]; error?: { message?: string } };
        if (!response.ok) throw new Error(body.error?.message ?? "Offers could not be loaded.");
        if (!cancelled) {
          setOffers(body.offers ?? []);
          setCustomConversions(body.customConversions ?? []);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Offers could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [hasInitialData, offersUrl]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        setOpen(false);
        setEditingOffer(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, saving]);

  function insertToken(token: string) {
    const input = urlRef.current;
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.value = `${input.value.slice(0, start)}${token}${input.value.slice(end)}`;
    input.focus();
    const cursor = start + token.length;
    input.setSelectionRange(cursor, cursor);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setSaving(true);
    setError(null);
    const form = new FormData(formElement);
    try {
      const response = await fetch(editingOffer ? `/api/admin/offers/${editingOffer.id}` : "/api/admin/offers", {
        method: editingOffer ? "PATCH" : "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ name: form.get("name"), offerUrl: form.get("offerUrl") }),
      });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Unable to save offer.");
      formElement.reset();
      setOpen(false);
      setEditingOffer(null);
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to save offer.");
    } finally {
      setSaving(false);
    }
  }

  async function duplicateOffer(offer: Offer) {
    setDuplicatingId(offer.id);
    setError(null);
    try {
      const response = await fetch("/api/admin/offers", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ name: `${offer.name} copy`, offerUrl: offer.offerUrl }),
      });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Unable to duplicate offer.");
      await load();
    } catch (duplicateError) {
      setError(duplicateError instanceof Error ? duplicateError.message : "Unable to duplicate offer.");
    } finally {
      setDuplicatingId(null);
    }
  }

  function closeModal() {
    if (saving) return;
    setOpen(false);
    setEditingOffer(null);
  }

  const filteredOffers = offers.filter((offer) => `${offer.name} ${offer.offerUrl ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const totalVisits = offers.reduce((total, offer) => total + offer.visits, 0);
  const totalConversions = offers.reduce((total, offer) => total + offer.conversions, 0);

  return <>
    <header className="flex flex-col gap-6 border-b-2 border-[#121212] pb-8 xl:flex-row xl:items-end xl:justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D02020]">Trakio / configuration</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">Offers</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-[#121212]">The destinations your campaigns send visitors to. Keep each offer reusable and easy to audit.</p>
      </div>
      <button type="button" onClick={() => { setError(null); setEditingOffer(null); setOpen(true); }} className="self-start border-2 border-[#121212] bg-[#1040C0] px-5 py-3 text-sm font-semibold text-white shadow-[3px_3px_0_#121212] hover:bg-[#1239a2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0] xl:self-auto">
        New offer <span aria-hidden="true">+</span>
      </button>
    </header>

    {dateRangeBar ? <div className="mt-6">{dateRangeBar}</div> : null}

    {error ? <div role="alert" className="mt-6 border-2 border-[#D02020] bg-white px-4 py-3 text-sm text-[#D02020]">{error}</div> : null}

    <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Offer summary">
      <div className="border-2 border-[#121212] bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#3e4855]">Configured offers</p>
        <p className="mt-2 text-3xl font-semibold tabular-nums">{offers.length}</p>
        <p className="mt-1 text-xs text-[#3e4855]">Reusable destinations</p>
      </div>
      <div className="border-2 border-[#121212] bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#3e4855]">Visits</p>
        <p className="mt-2 text-3xl font-semibold tabular-nums">{totalVisits.toLocaleString()}</p>
        <p className="mt-1 text-xs text-[#3e4855]">Across all offers</p>
      </div>
      <div className="border-2 border-[#121212] bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#3e4855]">Conversions</p>
        <p className="mt-2 text-3xl font-semibold tabular-nums">{totalConversions.toLocaleString()}</p>
        <p className="mt-1 text-xs text-[#3e4855]">Attributed to offers</p>
      </div>
      <div className="border-2 border-[#121212] bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#3e4855]">Conversion rate</p>
        <p className="mt-2 text-3xl font-semibold tabular-nums">{formatCvr(totalVisits, totalConversions)}</p>
        <p className="mt-1 text-xs text-[#3e4855]">Selected date range</p>
      </div>
    </section>

    <section className="mt-8 border-2 border-[#121212] bg-white" aria-label="Offer workspace">
      <div className="flex flex-col gap-4 border-b-2 border-[#121212] bg-[#E0E0E0] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Offer workspace</h2>
          <p className="mt-1 text-xs text-[#3e4855]">Showing {filteredOffers.length} of {offers.length} configured offers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="offer-search">Search offers</label>
          <input id="offer-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search offers" className="w-full border-2 border-[#121212] bg-white px-3 py-2 text-sm outline-none focus:border-[#1040C0] sm:w-56" />
          <button type="button" onClick={() => void load()} disabled={loading} className="border-2 border-[#121212] bg-white px-3 py-2 text-sm font-semibold hover:bg-[#F0C020] disabled:cursor-wait disabled:opacity-50">
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm" style={{ minWidth: `${940 + customConversions.length * 120}px` }}>
          <caption className="sr-only">Offer performance</caption>
          <thead className="bg-[#121212] text-xs uppercase tracking-[0.1em] text-white">
            <tr>
              <th className="px-4 py-3 font-semibold">Offer</th>
              <th className="px-4 py-3 font-semibold">Destination</th>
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
            {filteredOffers.map((offer) => {
              const isDuplicating = duplicatingId === offer.id;
              return (
                <tr key={offer.id} className="border-t border-[#D4D4D4] bg-white hover:bg-[#FFF5CC]">
                  <td className="max-w-[260px] px-4 py-3.5">
                    <p className="font-semibold text-[#121212]">{offer.name}</p>
                    <p className="mt-0.5 text-[11px] text-[#3e4855]">Reusable campaign destination</p>
                  </td>
                  <td className="max-w-[300px] px-4 py-3.5 text-xs text-[#3e4855]" title={offer.offerUrl ?? undefined}>
                    <span className={offer.offerUrl ? "font-mono" : "italic"}>{compactUrl(offer.offerUrl)}</span>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums">{offer.visits.toLocaleString()}</td>
                  <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums">{offer.conversions.toLocaleString()}</td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatCvr(offer.visits, offer.conversions)}</td>
                  {customConversions.map((conversion) => (
                    <td key={conversion.id} className="px-4 py-3.5 text-right font-mono tabular-nums">
                      {(offer.customConversionCounts[conversion.id] ?? 0).toLocaleString()}
                    </td>
                  ))}
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => { setError(null); setEditingOffer(offer); setOpen(true); }}
                        className="border-2 border-[#121212] bg-white px-2.5 py-1 text-xs font-semibold text-[#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={duplicatingId !== null || saving}
                        onClick={() => void duplicateOffer(offer)}
                        className="border-2 border-[#121212] bg-white px-2.5 py-1 text-xs font-semibold text-[#121212] hover:bg-[#F0C020] disabled:cursor-wait disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                      >
                        {isDuplicating ? "Duplicating…" : "Duplicate"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filteredOffers.length === 0 ? (
        <div className="border-t border-[#D4D4D4] px-6 py-10">
          <h2 className="text-lg font-semibold">{offers.length === 0 ? "No offers yet." : "No matching offers."}</h2>
          <p className="mt-2 text-sm text-[#121212]">
            {offers.length === 0 ? "Create an offer to make it available in campaign setup." : "Try a different name or destination."}
          </p>
          {offers.length === 0 ? (
            <button type="button" onClick={() => { setEditingOffer(null); setOpen(true); }} className="mt-4 border-2 border-[#121212] bg-[#1040C0] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1239a2]">
              Create first offer
            </button>
          ) : null}
        </div>
      ) : null}
    </section>

    {open ? (
      <div
        className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-[#121212]/45 p-3 sm:p-8"
        role="presentation"
        onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}
      >
        <section role="dialog" aria-modal="true" aria-labelledby="new-offer-title" className="my-4 w-full max-w-[720px] border-2 border-[#121212] bg-white shadow-[6px_6px_0_#121212] sm:my-10">
          <header className="flex items-center justify-between border-b-2 border-[#121212] px-5 py-4 sm:px-7">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[#D02020]">Offer configuration</p>
              <h2 id="new-offer-title" className="mt-1 text-xl font-semibold text-[#121212] sm:text-2xl">
                {editingOffer ? "Edit offer" : "New offer"}
              </h2>
            </div>
            <button type="button" onClick={closeModal} aria-label="Close offer dialog" className="border-2 border-[#121212] px-2 text-xl leading-7 text-[#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]">
              ×
            </button>
          </header>
          <form key={editingOffer?.id ?? "new"} onSubmit={submit} className="space-y-6 px-5 py-6 sm:px-7" noValidate>
            <div>
              <h3 className="text-lg font-semibold text-[#121212]">Destination details</h3>
              <p className="mt-1 text-sm text-[#121212]">Give this offer a recognizable name and add the money-site URL that receives the click ID.</p>
            </div>
            <label className={label}>
              Name
              <input required name="name" maxLength={200} defaultValue={editingOffer?.name ?? ""} className={field} placeholder="Offer name" autoFocus />
            </label>
            <div>
              <label className={label}>
                Offer URL
                <input ref={urlRef} required name="offerUrl" type="url" defaultValue={editingOffer?.offerUrl ?? ""} className={field} placeholder="https://example.com/offer?cid={clickid}" />
              </label>
              <p className="mt-2 border-2 border-[#121212] bg-[#E0E0E0] px-3 py-2.5 text-xs leading-5 text-[#3e4855]">
                Add the <strong>{`{clickid}`}</strong> token to pass the tracker click ID to the offer. Click a token below to insert it at the cursor.
              </p>
              <div className="mt-3 flex flex-wrap gap-2" aria-label="Offer URL token templates">
                {tokenTemplates.map((token) => (
                  <button key={token} type="button" onClick={() => insertToken(token)} className="border-2 border-[#121212] bg-[#E0E0E0] px-2 py-1 text-xs text-[#1040C0] hover:border-[#1040C0] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]">
                    {token}
                  </button>
                ))}
              </div>
            </div>
            <footer className="-mx-5 flex items-center justify-between border-t-2 border-[#121212] px-5 pt-5 sm:-mx-7 sm:px-7">
              <button type="button" onClick={closeModal} className="border-2 border-transparent px-4 py-2.5 text-sm font-semibold text-[#1040C0] hover:bg-[#E0E0E0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]">
                Cancel
              </button>
              <button disabled={saving} type="submit" className="border-2 border-[#121212] bg-[#1040C0] px-6 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0_#121212] hover:bg-[#1239a2] disabled:cursor-wait disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]">
                {saving ? "Saving…" : "Save offer"}
              </button>
            </footer>
          </form>
        </section>
      </div>
    ) : null}
  </>;
}
