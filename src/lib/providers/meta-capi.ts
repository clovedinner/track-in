import type { DeliveryResult, OutboxJob } from "@/lib/outbox/worker";

export const META_GRAPH_API_VERSION = "v21.0";

export const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "IDR",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

export type MetaProviderConfiguration = {
  pixelId: string;
  accessToken: string;
  testEventCode?: string;
  eventMapping?: Record<string, string>;
  externalId?: { parameter: string; token: string; enabled?: boolean };
  cost?: { parameter: string; token: string; enabled?: boolean };
  parameters?: Array<{ name: string; parameter?: string; token: string; enabled?: boolean }>;
  costCurrency?: "USD";
  postbackUrl?: string;
  postbackMode?: "single" | "per_event";
  eventPostbacks?: Array<{ customConversionId: string; url: string }>;
  postbackByEventType?: Record<string, string>;
};

export type MetaCapiRequest = {
  url: string;
  method: "POST";
  headers: {
    authorization: string;
    "content-type": "application/json";
  };
  body: string;
};

const STANDARD_META_EVENT_ALIASES: Record<string, string> = {
  purchase: "Purchase",
  ftd: "Purchase",
  first_deposit: "Purchase",
  "first-deposit": "Purchase",
  registration: "CompleteRegistration",
  completeregistration: "CompleteRegistration",
  signup: "CompleteRegistration",
  lead: "Lead",
  viewcontent: "ViewContent",
  addtocart: "AddToCart",
  initiatecheckout: "InitiateCheckout",
  subscribe: "Subscribe",
};

const TRANSIENT_META_ERROR_CODES = new Set([1, 2, 4, 17, 341, 613]);
const META_CAPI_TIMEOUT_MS = 10_000;

export function metaCapiEndpoint(pixelId: string): string {
  return `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${pixelId}/events`;
}

export function minorUnitsToMetaValue(valueMinor: bigint, currency: string): number {
  const normalizedCurrency = currency.trim().toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(normalizedCurrency)) {
    return Number(valueMinor);
  }
  return Number(valueMinor) / 100;
}

export function canonicalMetaEventName(
  eventType: string,
  metaEventName?: string,
  eventMapping?: Record<string, string>,
): string {
  const normalized = eventType.trim().toLowerCase();
  if (eventMapping) {
    const directMapped = eventMapping[normalized];
    if (typeof directMapped === "string" && directMapped.trim().length > 0) {
      return directMapped.trim();
    }
    for (const [key, mappedValue] of Object.entries(eventMapping)) {
      if (key.trim().toLowerCase() === normalized && typeof mappedValue === "string" && mappedValue.trim().length > 0) {
        return mappedValue.trim();
      }
    }
  }
  if (typeof metaEventName === "string" && metaEventName.trim().length > 0) {
    return metaEventName.trim();
  }
  const standard = STANDARD_META_EVENT_ALIASES[normalized];
  if (standard) {
    return standard;
  }
  return eventType;
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveFbclid(config: MetaProviderConfiguration, tokens: Record<string, unknown> | undefined): string | undefined {
  if (!tokens) return undefined;
  const configuredParam = config.externalId?.enabled !== false ? config.externalId?.parameter : undefined;
  if (configuredParam) {
    const configured = nonEmptyString(tokens[configuredParam]);
    if (configured) return configured;
  }
  const direct = nonEmptyString(tokens.fbclid) ?? nonEmptyString(tokens.FBCLID);
  if (direct) return direct;
  for (const [key, value] of Object.entries(tokens)) {
    if (key.toLowerCase() === "fbclid") {
      const candidate = nonEmptyString(value);
      if (candidate) return candidate;
    }
  }
  return undefined;
}

export function buildMetaCapiRequest(config: MetaProviderConfiguration, job: OutboxJob): MetaCapiRequest {
  const conversion = job.conversion;
  if (!conversion) {
    throw new Error("Conversion data is missing from the outbox job.");
  }

  const metadata = conversion.metadata && typeof conversion.metadata === "object" && !Array.isArray(conversion.metadata)
    ? conversion.metadata
    : {};

  const occurredAt = conversion.occurredAt ?? new Date();
  const eventTime = Math.floor(occurredAt.getTime() / 1000);
  const eventId = nonEmptyString(conversion.transactionReference) ?? conversion.eventId;
  const eventName = canonicalMetaEventName(
    conversion.eventType,
    nonEmptyString(metadata.metaEventName),
    config.eventMapping,
  );
  const eventSourceUrl = nonEmptyString(metadata.eventSourceUrl) ?? nonEmptyString(job.clickContext?.destinationUrl);

  const userData: Record<string, string> = {};
  const clientIpAddress = nonEmptyString(job.clickContext?.ipAddress);
  if (clientIpAddress) userData.client_ip_address = clientIpAddress;

  const clientUserAgent = nonEmptyString(job.clickContext?.userAgent);
  if (clientUserAgent) userData.client_user_agent = clientUserAgent;

  const fbp = nonEmptyString(metadata.fbp);
  if (fbp) userData.fbp = fbp;

  let fbc = nonEmptyString(metadata.fbc);
  if (!fbc) {
    const fbclid = resolveFbclid(config, job.clickTokens);
    if (fbclid) {
      const clickedAtMs = (job.clickContext?.clickedAt ?? occurredAt).getTime();
      fbc = `fb.1.${clickedAtMs}.${fbclid}`;
    }
  }
  if (fbc) userData.fbc = fbc;

  const eventPayload: Record<string, unknown> = {
    event_name: eventName,
    event_time: eventTime,
    event_id: eventId,
    action_source: "website",
    user_data: userData,
  };

  if (eventSourceUrl) {
    eventPayload.event_source_url = eventSourceUrl;
  }

  if (conversion.valueMinor > BigInt(0)) {
    eventPayload.custom_data = {
      value: minorUnitsToMetaValue(conversion.valueMinor, conversion.currency),
      currency: conversion.currency.trim().toUpperCase(),
    };
  }

  const bodyPayload: Record<string, unknown> = {
    data: [eventPayload],
  };
  const testEventCode = nonEmptyString(config.testEventCode);
  if (testEventCode) {
    bodyPayload.test_event_code = testEventCode;
  }

  return {
    url: metaCapiEndpoint(config.pixelId),
    method: "POST",
    headers: {
      authorization: `Bearer ${config.accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(bodyPayload),
  };
}

function sanitizeErrorMessage(message: string, bearerHeader: string): string {
  const token = bearerHeader.replace(/^Bearer\s+/i, "").trim();
  let sanitized = message;
  if (token.length > 0) {
    sanitized = sanitized.split(token).join("[redacted]");
  }
  sanitized = sanitized
    .replace(/access_token=[^&\s"']+/gi, "access_token=[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]");
  return sanitized.slice(0, 500);
}

export async function deliverMetaCapiRequest(
  request: MetaCapiRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<DeliveryResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), META_CAPI_TIMEOUT_MS);

  try {
    const response = await fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal: controller.signal,
    });

    let parsed: Record<string, unknown> | null = null;
    try {
      const text = await response.text();
      if (text.trim().length > 0) {
        const candidate: unknown = JSON.parse(text);
        if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
          parsed = candidate as Record<string, unknown>;
        }
      }
    } catch {
      parsed = null;
    }

    if (response.status >= 200 && response.status < 300) {
      const eventsReceived = typeof parsed?.events_received === "number" ? parsed.events_received : undefined;
      return {
        outcome: "delivered",
        responseStatus: response.status,
        responseSummary:
          eventsReceived !== undefined
            ? `Meta CAPI accepted event (events_received=${eventsReceived}).`
            : "Meta CAPI accepted event.",
      };
    }

    const graphError =
      parsed?.error && typeof parsed.error === "object" && !Array.isArray(parsed.error)
        ? (parsed.error as Record<string, unknown>)
        : null;
    const errorCode = typeof graphError?.code === "number" ? graphError.code : undefined;
    const rawDetail = typeof graphError?.message === "string" && graphError.message.trim().length > 0
      ? graphError.message.trim()
      : `HTTP ${response.status}`;
    const rawError = `Meta CAPI error (HTTP ${response.status}${errorCode !== undefined ? `, code ${errorCode}` : ""}): ${rawDetail}`;
    const sanitizedError = sanitizeErrorMessage(rawError, request.headers.authorization);

    const isTransient =
      response.status === 429 ||
      response.status >= 500 ||
      (errorCode !== undefined && TRANSIENT_META_ERROR_CODES.has(errorCode));

    return {
      outcome: "failed",
      kind: isTransient ? "transient" : "permanent",
      responseStatus: response.status,
      error: sanitizedError,
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    return {
      outcome: "failed",
      kind: "transient",
      error: isAbort ? "Meta CAPI request timed out." : "Meta CAPI network request failed.",
    };
  } finally {
    clearTimeout(timer);
  }
}
