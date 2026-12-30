import { buildCampaignTrackingUrl, buildDirectCampaignUrl, buildMappedCampaignTrackingUrl, getTrackingUrlDefinition } from "@/lib/tracking/campaign-url";
import { generateDefaultGtmSnippets } from "@/lib/setup/gtm-snippets";
import { buildMetaBridgeTag } from "@/lib/setup/meta-bridge-script";
import { parseProviderId, validateProviderConfiguration, type BuiltinProviderId, type ProviderId } from "@/lib/providers/config";

export type CampaignSetupInput = {
  id: string;
  slug: string;
  name: string;
  status: string;
  trackingMode?: string;
  destinationUrl: string;
  offerId?: string | null;
  defaultCurrency: string;
  allowedTrackingParameters: unknown;
  trafficSource: {
    type: string;
    enabled: boolean;
    configuration: unknown;
  } | null;
};

export type CampaignSetupReport = {
  campaign: { id: string; name: string; slug: string; status: string; destinationUrl: string };
  trackerBaseUrl: string;
  trackingMode: string;
  trackingUrls: Partial<Record<ProviderId, string>>;
  metaBridgeTag?: string;
  gtm: ReturnType<typeof generateDefaultGtmSnippets>;
  checks: {
    campaignActive: boolean;
    destinationHttps: boolean;
    providerConfigured: boolean;
    providerEnabled: boolean;
    providerTokenAllowlisted: boolean;
    externalCalls: false;
  };
  provider: ProviderId | null;
  providerError: string | null;
};

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : [];
}

function safeProvider(value: string | undefined): ProviderId | null {
  if (!value) return null;
  try { return parseProviderId(value); } catch { return null; }
}

function isBuiltinProvider(provider: ProviderId): provider is BuiltinProviderId {
  return provider === "trafficstars" || provider === "propeller" || provider === "trafficjunky";
}

function hasProviderToken(provider: ProviderId | null, allowed: string[], configuration: unknown): boolean {
  if (!provider) return false;
  if (provider === "meta") return true;
  const record = configuration && typeof configuration === "object" ? configuration as Record<string, unknown> : {};
  const externalId = record.externalId as { parameter?: string; enabled?: boolean } | undefined;
  const tokenParameter = externalId?.enabled !== false && externalId?.parameter
    ? externalId.parameter
    : isBuiltinProvider(provider)
      ? getTrackingUrlDefinition(provider).tokenParameter
      : undefined;
  if (!tokenParameter) return false;
  return allowed.some((name) => name.toLowerCase() === tokenParameter.toLowerCase());
}

function normalizeBaseUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Application URL must use HTTP or HTTPS.");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function preserveDoubleBraceMacros(url: string): string {
  return url.replace(/%7B%7B([A-Za-z0-9_.-]+)%7D%7D/gi, "{{$1}}");
}

export function buildCampaignSetupReport(input: CampaignSetupInput, trackerBaseUrl: string): CampaignSetupReport {
  const baseUrl = normalizeBaseUrl(trackerBaseUrl);
  const provider = safeProvider(input.trafficSource?.type);
  const trackingMode = provider === "meta" ? "direct" : (input.trackingMode ?? "redirect");
  const allowedTrackingParameters = asStringArray(input.allowedTrackingParameters);
  let trackingUrls: Partial<Record<ProviderId, string>> = {};
  let trackingError: string | null = null;
  const metaBridgeTag = provider === "meta" ? buildMetaBridgeTag(baseUrl) : undefined;
  if (provider) {
    try {
      const configuration = input.trafficSource?.configuration;
      const record = configuration && typeof configuration === "object" && !Array.isArray(configuration) ? configuration as Record<string, unknown> : {};
      const externalId = record.externalId && typeof record.externalId === "object" && !Array.isArray(record.externalId) ? record.externalId as { parameter?: string; token?: string; enabled?: boolean } : undefined;
      const cost = record.cost && typeof record.cost === "object" && !Array.isArray(record.cost) ? record.cost as { parameter?: string; token?: string; enabled?: boolean } : undefined;
      const parameters = Array.isArray(record.parameters) ? record.parameters as Array<{ parameter?: string; token?: string; enabled?: boolean }> : [];
      if (trackingMode === "direct" || provider === "meta") {
        const offerUrl = input.destinationUrl;
        const effectiveExternalId = provider === "meta"
          ? (externalId ?? { parameter: "fbclid", token: "{{fbclid}}", enabled: true })
          : externalId;
        const directUrl = buildDirectCampaignUrl({
          offerUrl,
          campaignId: input.id,
          offerId: input.offerId ?? undefined,
          externalId: effectiveExternalId,
          cost,
          parameters,
        });
        trackingUrls = { [provider]: provider === "meta" ? preserveDoubleBraceMacros(directUrl) : directUrl };
      } else if (externalId || !isBuiltinProvider(provider)) {
        trackingUrls = { [provider]: buildMappedCampaignTrackingUrl({ trackerBaseUrl: baseUrl, campaignSlug: input.slug, externalId, cost, parameters }) };
      } else {
        const additionalParameters = cost?.enabled !== false && cost?.parameter && cost?.token ? { [cost.parameter]: cost.token } : {};
        const trackingParameters = [...allowedTrackingParameters];
        const providerTokenParameter = getTrackingUrlDefinition(provider).tokenParameter;
        if (!trackingParameters.some((name) => name.toLowerCase() === providerTokenParameter.toLowerCase())) trackingParameters.push(providerTokenParameter);
        if (Object.keys(additionalParameters).length > 0) trackingParameters.push(...Object.keys(additionalParameters).filter((name) => !trackingParameters.includes(name)));
        trackingUrls = { [provider]: buildCampaignTrackingUrl({ trackerBaseUrl: baseUrl, campaignSlug: input.slug, provider, allowedTrackingParameters: trackingParameters, additionalParameters }) };
      }
    } catch (error) {
      trackingError = error instanceof Error ? error.message : "Tracking URL configuration is invalid.";
    }
  }
  let providerError: string | null = null;
  let providerConfigured = false;
  if (input.trafficSource && provider) {
    try { validateProviderConfiguration(provider, input.trafficSource.configuration); providerConfigured = true; }
    catch (error) { providerError = error instanceof Error ? error.message : "Provider configuration is invalid."; }
  } else if (input.trafficSource) {
    providerError = "Traffic source type is not supported.";
  }
  providerError ??= trackingError;

  return {
    campaign: { id: input.id, name: input.name, slug: input.slug, status: input.status, destinationUrl: input.destinationUrl },
    trackerBaseUrl: baseUrl,
    trackingMode,
    trackingUrls,
    ...(metaBridgeTag ? { metaBridgeTag } : {}),
    gtm: generateDefaultGtmSnippets(baseUrl),
    checks: {
      campaignActive: input.status === "active",
      destinationHttps: input.destinationUrl.startsWith("https://"),
      providerConfigured,
      providerEnabled: input.trafficSource?.enabled === true,
      providerTokenAllowlisted: hasProviderToken(provider, allowedTrackingParameters, input.trafficSource?.configuration),
      externalCalls: false,
    },
    provider,
    providerError,
  };
}
