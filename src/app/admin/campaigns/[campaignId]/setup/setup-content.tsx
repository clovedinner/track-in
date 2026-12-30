import Link from "next/link";

import { getRuntimeEnvironment } from "@/lib/config/environment";
import { buildCampaignSetupReport, type CampaignSetupInput } from "@/lib/setup/campaign-setup";
import { buildCampaignTrackingScript } from "@/lib/setup/campaign-tracking-script";
import CopyableSnippet from "./copyable-snippet";
import SetupTestButton from "./setup-test-button";

type ReadinessCheck = {
  label: string;
  pass: boolean;
  subtext?: string;
  fixHint?: string;
  fixHref?: string;
  fixLinkLabel?: string;
};

function StepCard({
  step,
  headingId,
  title,
  summary,
  children,
}: {
  step: number;
  headingId: string;
  title: string;
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="border-2 border-[#121212] bg-white p-5 shadow-[4px_4px_0_#121212] sm:p-6">
      <div className="flex items-start gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#121212] bg-[#F0C020] font-mono text-sm font-black text-[#121212]">
          {String(step).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#D02020]">Step {step}</p>
          <h2 id={headingId} className="mt-1 text-xl font-black tracking-[-0.02em] text-[#121212]">{title}</h2>
          <p className="mt-1.5 text-sm leading-6 text-[#3e4855]">{summary}</p>
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default function CampaignSetupContent({ campaign }: { campaign: CampaignSetupInput }) {
  const environment = getRuntimeEnvironment();
  const report = buildCampaignSetupReport(campaign, environment.trackerUrl ?? environment.appUrl ?? "http://localhost:3000");
  const isMeta = report.provider === "meta";
  const isDirect = report.trackingMode === "direct";
  const installScript = isDirect && !isMeta ? buildCampaignTrackingScript(report.trackerBaseUrl) : null;
  const setupEnabled = process.env.TRACK_IN_ALLOW_TEST_SETUP === "1";

  const readinessChecks: ReadinessCheck[] = [
    {
      label: "Active campaign",
      pass: report.checks.campaignActive,
      fixHint: "Activate this campaign so it accepts live clicks.",
      fixHref: `/admin/campaigns/${campaign.id}`,
      fixLinkLabel: "Open campaign status →",
    },
    {
      label: "HTTPS destination",
      pass: report.checks.destinationHttps,
      fixHint: "Set an https:// offer URL before sending ad traffic.",
      fixHref: "/admin/offers",
      fixLinkLabel: "Update offer URL →",
    },
    {
      label: "Provider configured",
      pass: report.checks.providerConfigured,
      fixHint: isMeta
        ? "Configure a valid Meta Pixel ID and Conversions API Access Token."
        : "Attach a valid traffic source with a postback configuration.",
      fixHref: "/admin/traffic-sources",
      fixLinkLabel: "Configure traffic source →",
    },
    {
      label: "Provider enabled",
      pass: report.checks.providerEnabled,
      fixHint: isMeta
        ? "Enable the attached Meta Ads traffic source to deliver CAPI events."
        : "Enable the attached traffic source to deliver postbacks.",
      fixHref: "/admin/traffic-sources",
      fixLinkLabel: "Manage traffic sources →",
    },
    {
      label: "Safe test isolation",
      pass: !report.checks.externalCalls,
      subtext: "Test visits never call ad networks",
    },
  ];

  const trackingUrlValues = Object.values(report.trackingUrls);

  return (
    <div className="space-y-8 px-5 py-7 sm:px-8">
      <header className="border-b-2 border-[#121212] pb-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="border-2 border-[#121212] bg-[#F0C020] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.14em] text-[#121212]">
            {isMeta ? "Meta Ads · Direct mode" : isDirect ? "Direct mode" : "Redirect mode"}
          </span>
          <p className="font-mono text-sm text-[#3e4855]">{report.campaign.slug}</p>
        </div>
        <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] text-[#121212]">Campaign setup</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#121212]">
          {isMeta
            ? "Follow these 3 steps to paste the Trakio Meta Bridge script into your money site’s <head>, use the Direct URL in Meta Ads, and verify browser + server CAPI deduplication."
            : isDirect
              ? "Follow these 4 steps to install the Direct tracking script in GTM, launch your Direct campaign URL, connect conversion postbacks (via server-to-server GET callback or GTM), and verify attribution with a safe test visit."
              : "Follow these 3 steps to copy your Trakio tracking URL into your ad platform, connect conversion postbacks (via server-to-server GET callback or GTM), and verify attribution with a safe test visit."}
        </p>
      </header>

      <section className="grid gap-px border-2 border-[#121212] bg-[#121212] sm:grid-cols-2 lg:grid-cols-5" aria-label="Setup checks">
        {readinessChecks.map((check) => (
          <div key={check.label} className="bg-white px-4 py-4" title={check.subtext}>
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-[#121212]">{check.label}</p>
            <p className={`mt-2 text-sm font-bold ${check.pass ? "text-[#121212]" : "text-[#D02020]"}`}>
              {check.pass ? "Ready" : "Needs attention"}
            </p>
            {check.subtext ? (
              <p className="mt-1 text-xs text-[#3e4855]">{check.subtext}</p>
            ) : null}
            {!check.pass && check.fixHint ? (
              <div className="mt-2 space-y-1">
                <p className="text-xs leading-5 text-[#3e4855]">{check.fixHint}</p>
                {check.fixHref && check.fixLinkLabel ? (
                  <Link href={check.fixHref} className="inline-block text-xs font-bold text-[#1040C0] hover:underline">
                    {check.fixLinkLabel}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </section>

      {report.providerError ? (
        <p role="alert" className="border-2 border-[#D02020] bg-white px-4 py-3 text-sm font-medium text-[#D02020]">
          {report.providerError}
        </p>
      ) : null}

      {isMeta ? (
        <div className="space-y-6">
          <StepCard
            step={1}
            headingId="meta-bridge-heading"
            title="Paste Meta Bridge <head> Script"
            summary="Paste inside <head> on your money site. Automatically hooks fbq() calls with shared eventID deduplication and tracks PageView drop-off."
          >
            <div className="border-2 border-[#121212] bg-[#F0C020] px-4 py-3 text-sm leading-6">
              <p className="font-bold text-[#121212]">Meta bridge endpoint</p>
              <code className="mt-1 block break-all text-xs text-[#121212]">{report.trackerBaseUrl}/g/meta.js</code>
            </div>
            {report.metaBridgeTag ? (
              <CopyableSnippet value={report.metaBridgeTag} title="HTML tag for money site <head>" buttonLabel="Copy tag" />
            ) : null}
          </StepCard>

          <StepCard
            step={2}
            headingId="tracking-url-heading"
            title="Copy Meta Ad Direct URL"
            summary="Paste this Direct URL as your Meta Ads Website URL. Trakio records clicks on landing and preserves fbclid and your configured parameters."
          >
            {trackingUrlValues.map((url) => (
              <CopyableSnippet
                key={url}
                value={url}
                title="Meta Ad Direct URL"
                buttonLabel="Copy URL"
              />
            ))}
          </StepCard>

          <StepCard
            step={3}
            headingId="verify-test-heading"
            title="Verify in Meta Events Manager & Trakio"
            summary="Confirm deduplicated Browser Pixel + Server CAPI delivery before scaling spend."
          >
            <ol className="mb-4 list-decimal space-y-2 border-2 border-[#121212] bg-[#F0F0F0] py-3 pl-8 pr-4 text-xs leading-5 text-[#121212]">
              <li>Add your <strong>Test Event Code</strong> from Meta Events Manager → Test Events in your Meta traffic source settings.</li>
              <li>Open your Meta Ad Direct URL in a browser, confirm <code className="font-mono">PageView</code> increments <strong>Landed</strong> on this campaign, and trigger a conversion event.</li>
              <li>Verify Meta Events Manager shows both <strong>Browser</strong> and <strong>Server</strong> events deduplicated under the same <code className="font-mono">event_id</code>, then remove the Test Event Code when ready to go live.</li>
            </ol>
            <SetupTestButton campaignId={campaign.id} enabled={setupEnabled} />
          </StepCard>
        </div>
      ) : (
        <div className="space-y-6">
          {isDirect && installScript ? (
            <StepCard
              step={1}
              headingId="install-heading"
              title="Install Direct Tracking Script in GTM"
              summary="Fire this Custom HTML tag on your landing page whenever the page URL contains cpid= so Trakio records the visit and sets the first-party trackin_cid cookie."
            >
              <div className="border-2 border-[#121212] bg-[#F0C020] px-4 py-3 text-sm leading-6">
                <p className="font-bold text-[#121212]">Tracker script endpoint</p>
                <code className="mt-1 block break-all text-xs text-[#121212]">{report.trackerBaseUrl}/g/.js</code>
              </div>
              <CopyableSnippet value={installScript} title="Custom HTML for GTM (Page View when URL contains cpid=)" buttonLabel="Copy script" />
            </StepCard>
          ) : null}

          <StepCard
            step={isDirect ? 2 : 1}
            headingId="tracking-url-heading"
            title={isDirect ? "Copy Direct Campaign URL" : "Copy Tracking URL"}
            summary={isDirect
              ? "Paste this Direct URL into your ad platform campaign destination. Provider macros are preserved for expansion by the ad network."
              : "Paste this tracking URL into your ad platform campaign destination. Trakio records each click and forwards visitors to your offer with cid attached."}
          >
            {trackingUrlValues.map((url) => (
              <CopyableSnippet
                key={url}
                value={url}
                title={isDirect ? "Direct Campaign URL" : "Tracking URL"}
                buttonLabel="Copy URL"
              />
            ))}
            {trackingUrlValues.length === 0 ? (
              <div className="border-2 border-[#D02020] bg-[#F0F0F0] p-4 text-sm text-[#D02020]">
                <p>Add a supported traffic source before generating a tracking URL.</p>
                <Link href="/admin/traffic-sources" className="mt-2 inline-block font-bold text-[#1040C0] hover:underline">
                  Configure traffic sources →
                </Link>
              </div>
            ) : null}
          </StepCard>

          <StepCard
            step={isDirect ? 3 : 2}
            headingId="postback-heading"
            title="Conversion Postback URLs (S2S or GTM)"
            summary="Use these GET URLs either from your money-site backend (Server-to-Server) or as GTM Custom Image tags. No credentials required."
          >
            <div className="mb-4 space-y-1.5 border-2 border-[#121212] bg-[#F0F0F0] px-4 py-3 text-xs leading-5 text-[#121212]">
              <p>
                <strong>Server-to-Server (no thank-you page / no GTM):</strong> Send an HTTP{" "}
                <code className="font-mono font-bold">GET</code> request from your backend replacing{" "}
                <code className="font-mono font-bold">{"{{ClickID}}"}</code> with the player&apos;s saved{" "}
                <code className="font-mono font-bold">cid</code> (optional{" "}
                <code className="font-mono font-bold">{"&payout={amount}&currency=MYR&txid={id}"}</code>).
              </p>
              <p>
                <strong>GTM (thank-you pages):</strong> Paste as a Custom Image tag and map{" "}
                <code className="font-mono font-bold">{"{{ClickID}}"}</code> to your GTM variable (
                <code className="font-mono font-bold">trackin_cid</code> cookie in Direct mode).
              </p>
            </div>
            {report.gtm.snippets.map((snippet) => (
              <CopyableSnippet key={snippet.eventType} value={snippet.imageUrl} title={`${snippet.label} postback URL`} buttonLabel="Copy URL" />
            ))}
          </StepCard>

          <StepCard
            step={isDirect ? 4 : 3}
            headingId="verify-test-heading"
            title="Verify with a Safe Test Visit"
            summary="Create a marked setup click to confirm your campaign records visits and appends cid cleanly without calling any external ad network."
          >
            <SetupTestButton campaignId={campaign.id} enabled={setupEnabled} />
          </StepCard>
        </div>
      )}
    </div>
  );
}
