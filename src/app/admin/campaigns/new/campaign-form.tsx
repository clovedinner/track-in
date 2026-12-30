"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

export type CampaignFormTrafficSource = {
  id: string;
  name: string;
  type: string;
  configuration?: unknown;
};

export type CampaignFormOffer = {
  id: string;
  name: string;
  offerUrl?: string | null;
};

type CampaignToEdit = {
  id: string;
  name: string;
  trafficSourceId: string | null;
  trafficSourceName: string | null;
  offerId: string | null;
  trackingMode: string;
};

type EditMode = { campaign: CampaignToEdit; onClose: () => void; onSaved: () => void };
type CreatedCampaign = { id: string; name: string };

type CampaignFormProps = {
  edit?: EditMode;
  mode?: "page" | "modal";
  initialSources?: CampaignFormTrafficSource[];
  initialOffers?: CampaignFormOffer[];
};

const fieldClass = "mt-2 block w-full border-2 border-[#121212] bg-white px-3 py-2.5 text-sm text-[#121212] outline-none transition focus:border-[#1040C0] focus:ring-2 focus:ring-[#1040C0]/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]";
const labelClass = "block text-xs font-bold uppercase tracking-[0.1em] text-[#3e4855]";

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90) || `campaign-${Date.now()}`;
}

export default function CampaignForm({ edit, mode, initialSources, initialOffers }: CampaignFormProps) {
  const campaign = edit?.campaign;
  const resolvedMode = mode ?? (edit ? "modal" : "page");
  const hasInitialLists = initialSources !== undefined && initialOffers !== undefined;

  const [sourceId, setSourceId] = useState(campaign?.trafficSourceId ?? "");
  const [offerId, setOfferId] = useState(campaign?.offerId ?? "");
  const [trackingMode, setTrackingMode] = useState<"redirect" | "direct">(
    campaign?.trackingMode === "direct" ? "direct" : "redirect",
  );
  const [listFailed, setListFailed] = useState(false);
  const [sources, setSources] = useState<CampaignFormTrafficSource[]>(initialSources ?? []);
  const [offers, setOffers] = useState<CampaignFormOffer[]>(initialOffers ?? []);
  const [loadingLists, setLoadingLists] = useState(!hasInitialLists);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<CreatedCampaign | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (hasInitialLists) return;
    let cancelled = false;
    fetch("/api/admin/campaigns/options", { headers: { accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error("Campaign options could not be loaded.");
        return await response.json() as { trafficSources: CampaignFormTrafficSource[]; offers: CampaignFormOffer[] };
      })
      .then(({ trafficSources, offers: loadedOffers }) => {
        if (!cancelled) {
          setSources(trafficSources);
          setOffers(loadedOffers);
          setLoadingLists(false);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setListFailed(true);
          setError(loadError instanceof Error ? loadError.message : "Selectors could not be loaded.");
          setLoadingLists(false);
        }
      });
    return () => { cancelled = true; };
  }, [hasInitialLists]);

  useEffect(() => {
    if (resolvedMode !== "modal" || !edit) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        edit?.onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resolvedMode, edit, submitting]);

  const selectedSource = sources.find((source) => source.id === sourceId) ?? null;
  const selectedOffer = offers.find((offer) => offer.id === offerId) ?? null;
  const isMetaSource = selectedSource?.type === "meta";
  const effectiveTrackingMode: "redirect" | "direct" = isMetaSource ? "direct" : trackingMode;

  const canSave = !submitting && !loadingLists && !listFailed &&
    (campaign ? (sourceId !== "" || campaign.trafficSourceId === null) && (offerId !== "" || campaign.offerId === null) : sourceId !== "" && offerId !== "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setError(null);
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const trafficSourceId = sourceId;
    const body = campaign ? {
      ...(name !== campaign.name ? { name } : {}),
      ...(trafficSourceId !== (campaign.trafficSourceId ?? "") ? { trafficSourceId } : {}),
      ...(offerId !== (campaign.offerId ?? "") ? { offerId } : {}),
      ...(effectiveTrackingMode !== campaign.trackingMode ? { trackingMode: effectiveTrackingMode } : {}),
    } : {
      name,
      slug: slugify(name),
      trafficSourceId,
      offerId,
      trackingMode: effectiveTrackingMode,
      status: "active",
      defaultCurrency: "USD",
      destinationUrl: "https://pending.invalid/",
      allowedTrackingParameters: [],
    };
    try {
      if (edit && Object.keys(body).length === 0) {
        edit.onClose();
        return;
      }
      const response = await fetch(campaign ? `/api/admin/campaigns/${campaign.id}` : "/api/admin/campaigns", {
        method: campaign ? "PATCH" : "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { campaign?: CreatedCampaign; error?: { message?: string } };
      if (!response.ok || !result.campaign) throw new Error(result.error?.message ?? "Unable to save campaign.");
      if (edit) edit.onSaved();
      else setSuccess(result.campaign);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to save campaign.");
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    const successCard = (
      <div className="w-full max-w-2xl border-2 border-[#121212] bg-white p-7 shadow-[6px_6px_0_#121212]">
        <p className="inline-block border-2 border-[#121212] bg-[#F0C020] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#121212]">
          Campaign created
        </p>
        <h2 id="campaign-created-title" className="mt-4 text-2xl font-black tracking-[-0.03em] text-[#121212]">
          {success.name}
        </h2>
        <p className="mt-2 text-sm leading-6 text-[#3e4855]">
          Your campaign is active and ready. Next, open setup to copy your tracking URL and configure your GTM conversion tags.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3 text-sm font-semibold">
          <Link
            href={`/admin/campaigns/${success.id}/setup`}
            className="border-2 border-[#121212] bg-[#1040C0] px-5 py-2.5 text-white shadow-[3px_3px_0_#121212] hover:bg-[#D02020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
          >
            Open setup &amp; copy tracking URL →
          </Link>
          <Link
            href="/admin/campaigns"
            className="border-2 border-[#121212] bg-white px-4 py-2.5 text-[#121212] hover:bg-[#E0E0E0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
          >
            Back to campaigns
          </Link>
        </div>
      </div>
    );

    if (resolvedMode === "modal") {
      return (
        <section className="fixed inset-0 z-20 flex items-center justify-center bg-[#121212]/35 p-4" role="dialog" aria-modal="true" aria-labelledby="campaign-created-title">
          {successCard}
        </section>
      );
    }

    return <section aria-labelledby="campaign-created-title">{successCard}</section>;
  }

  const cancelClass = "border-2 border-transparent px-4 py-2.5 text-sm font-semibold text-[#1040C0] hover:bg-[#E0E0E0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]";
  const missingSources = !edit && !loadingLists && !listFailed && sources.length === 0;
  const missingOffers = !edit && !loadingLists && !listFailed && offers.length === 0;

  const formContent = (
    <div className={resolvedMode === "modal"
      ? "my-4 w-full max-w-[760px] border-2 border-[#121212] bg-white shadow-2xl sm:my-10"
      : "border-2 border-[#121212] bg-white shadow-[6px_6px_0_#121212]"}
    >
      {resolvedMode === "modal" ? (
        <header className="flex items-center justify-between border-b-2 border-[#121212] px-5 py-4 sm:px-7">
          <h2 id="new-campaign-title" className="text-xl font-bold text-[#121212] sm:text-2xl">
            {edit ? "Edit campaign" : "New campaign"}
          </h2>
          {edit ? (
            <button type="button" onClick={edit.onClose} disabled={submitting} aria-label="Close edit campaign" className="text-2xl leading-none text-[#1040C0] hover:text-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]">
              ×
            </button>
          ) : (
            <Link href="/admin/campaigns" aria-label="Close new campaign" className="text-2xl leading-none text-[#1040C0] hover:text-[#121212] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]">
              ×
            </Link>
          )}
        </header>
      ) : null}

      <form onSubmit={submit} className="space-y-6 px-5 py-7 sm:px-7">
        {error ? <div role="alert" className="border-2 border-[#D02020] bg-[#F0F0F0] px-4 py-3 text-sm text-[#D02020]">{error}</div> : null}

        {missingSources || missingOffers ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {missingSources ? (
              <div className="border-2 border-[#121212] bg-[#F0C020] p-4 shadow-[3px_3px_0_#121212]">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#121212]">Prerequisite needed</p>
                <p className="mt-1 text-sm font-medium text-[#121212]">Create an enabled traffic source before launching a campaign.</p>
                <Link
                  href="/admin/traffic-sources"
                  className="mt-3 inline-block border-2 border-[#121212] bg-white px-3.5 py-2 text-xs font-bold uppercase tracking-[0.08em] text-[#121212] hover:bg-[#121212] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                >
                  Create traffic source →
                </Link>
              </div>
            ) : null}
            {missingOffers ? (
              <div className="border-2 border-[#121212] bg-[#F0C020] p-4 shadow-[3px_3px_0_#121212]">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#121212]">Prerequisite needed</p>
                <p className="mt-1 text-sm font-medium text-[#121212]">Create an offer with a destination URL before launching a campaign.</p>
                <Link
                  href="/admin/offers"
                  className="mt-3 inline-block border-2 border-[#121212] bg-white px-3.5 py-2 text-xs font-bold uppercase tracking-[0.08em] text-[#121212] hover:bg-[#121212] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
                >
                  Create offer →
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        <label className={labelClass}>
          Campaign name
          <input required name="name" defaultValue={campaign?.name ?? ""} maxLength={200} className={fieldClass} placeholder="e.g. Meta Search — Q4 Offer" autoFocus />
        </label>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className={labelClass}>
            Traffic source
            <select
              name="trafficSourceId"
              value={sourceId}
              onChange={(event) => {
                const nextId = event.target.value;
                setSourceId(nextId);
                const nextSource = sources.find((source) => source.id === nextId);
                if (nextSource?.type === "meta") {
                  setTrackingMode("direct");
                }
              }}
              className={fieldClass}
              disabled={loadingLists}
            >
              <option value="">{loadingLists ? "Loading traffic sources…" : "Select traffic source"}</option>
              {campaign?.trafficSourceId && !sources.some((source) => source.id === campaign.trafficSourceId) ? (
                <option value={campaign.trafficSourceId}>{campaign.trafficSourceName ?? "Saved traffic source"}{loadingLists ? "" : " (unavailable)"}</option>
              ) : null}
              {sources.map((source) => (
                <option key={source.id} value={source.id}>{source.name} ({source.type})</option>
              ))}
            </select>
          </label>

          <label className={labelClass}>
            Offer
            <select name="offerId" value={offerId} onChange={(event) => setOfferId(event.target.value)} className={fieldClass} disabled={loadingLists}>
              <option value="">{loadingLists ? "Loading offers…" : "Select offer"}</option>
              {campaign?.offerId && !offers.some((offer) => offer.id === campaign.offerId) ? (
                <option value={campaign.offerId}>Saved offer</option>
              ) : null}
              {offers.map((offer) => (
                <option key={offer.id} value={offer.id}>{offer.name}</option>
              ))}
            </select>
          </label>
        </div>

        <fieldset>
          <legend className={labelClass}>Campaign routing</legend>
          {isMetaSource ? (
            <p className="mt-2 border-2 border-[#121212] bg-[#F0C020]/30 px-3 py-2 text-xs font-medium text-[#121212]">
              Meta Ads campaigns use Direct mode so your ad links straight to your money site.
            </p>
          ) : null}
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className={`border-2 border-[#121212] p-3.5 text-sm transition ${
              isMetaSource
                ? "cursor-not-allowed bg-[#F0F0F0] opacity-50"
                : effectiveTrackingMode === "redirect"
                  ? "cursor-pointer bg-[#F0C020]/30 shadow-[3px_3px_0_#121212]"
                  : "cursor-pointer bg-white hover:bg-[#F0F0F0]"
            }`}>
              <span className="flex items-center font-semibold text-[#121212]">
                <input
                  type="radio"
                  name="trackingMode"
                  value="redirect"
                  disabled={isMetaSource}
                  checked={effectiveTrackingMode === "redirect"}
                  onChange={() => setTrackingMode("redirect")}
                  className="mr-2 accent-[#1040C0]"
                />
                Redirect through Trakio tracker
              </span>
              <span className="mt-1.5 block pl-5 text-xs leading-5 text-[#3e4855]">
                Sends ad clicks through your Trakio tracking link first, records the visit, and forwards visitors with <code className="font-mono text-[#121212]">cid</code>.
              </span>
            </label>

            <label className={`cursor-pointer border-2 border-[#121212] p-3.5 text-sm transition ${effectiveTrackingMode === "direct" ? "bg-[#F0C020]/30 shadow-[3px_3px_0_#121212]" : "bg-white hover:bg-[#F0F0F0]"}`}>
              <span className="flex items-center font-semibold text-[#121212]">
                <input
                  type="radio"
                  name="trackingMode"
                  value="direct"
                  checked={effectiveTrackingMode === "direct"}
                  onChange={() => setTrackingMode("direct")}
                  className="mr-2 accent-[#1040C0]"
                />
                Direct to offer URL
              </span>
              <span className="mt-1.5 block pl-5 text-xs leading-5 text-[#3e4855]">
                {isMetaSource
                  ? "Lands Meta Ads clicks directly on your money site with the Trakio /g/meta.js bridge script."
                  : "Lands visitors directly on the offer page without a redirect hop; requires the Trakio Direct script in GTM."}
              </span>
            </label>
          </div>
        </fieldset>

        <aside aria-label="Selection summary" className="border-2 border-[#121212] bg-[#F0F0F0] p-4">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#121212]">Selection summary</p>
          <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-semibold uppercase tracking-[0.08em] text-[#3e4855]">Offer destination URL</dt>
              <dd className="mt-1 break-all font-mono text-[#121212]">
                {selectedOffer
                  ? (selectedOffer.offerUrl || "No destination URL saved on this offer yet")
                  : "Select an offer above to preview its destination"}
              </dd>
            </div>
            <div>
              <dt className="font-semibold uppercase tracking-[0.08em] text-[#3e4855]">Routing comparison</dt>
              <dd className="mt-1 leading-5 text-[#121212]">
                {isMetaSource ? (
                  <><strong>Meta Ads Direct</strong> links straight to your money site. After creating this campaign, paste the <code className="font-mono">/g/meta.js</code> bridge script into your site’s <code className="font-mono">&lt;head&gt;</code>.</>
                ) : effectiveTrackingMode === "redirect" ? (
                  <><strong>Redirect</strong> sends clicks through Trakio first (fastest setup, no landing-page script needed). Switch to <strong>Direct</strong> if your ad platform forbids redirect links.</>
                ) : (
                  <><strong>Direct</strong> lands visitors straight on the offer with a GTM script capturing clicks into a first-party cookie. Switch to <strong>Redirect</strong> for server-side redirect tracking.</>
                )}
                {selectedSource ? <span className="mt-1 block text-[#3e4855]">Source: {selectedSource.name} ({selectedSource.type})</span> : null}
              </dd>
            </div>
          </dl>
        </aside>

        <footer className="-mx-5 flex items-center justify-between border-t-2 border-[#121212] px-5 pt-5 sm:-mx-7 sm:px-7">
          {edit ? (
            <button type="button" onClick={edit.onClose} disabled={submitting} className={cancelClass}>Cancel</button>
          ) : (
            <Link href="/admin/campaigns" className={cancelClass}>Cancel</Link>
          )}
          <button
            disabled={!canSave}
            type="submit"
            className="border-2 border-[#121212] bg-[#1040C0] px-6 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0_#121212] hover:bg-[#D02020] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
          >
            {submitting ? "Saving…" : edit ? "Save changes" : "Create campaign"}
          </button>
        </footer>
      </form>
    </div>
  );

  if (resolvedMode === "modal") {
    return (
      <section
        className="fixed inset-0 z-20 flex items-start justify-center overflow-y-auto bg-[#121212]/35 p-3 sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-campaign-title"
        onClick={(event) => {
          if (event.target === event.currentTarget && !submitting) {
            edit?.onClose();
          }
        }}
      >
        {formContent}
      </section>
    );
  }

  return formContent;
}
