import { createHash, timingSafeEqual } from "node:crypto";

import { ZERO_DECIMAL_CURRENCIES } from "@/lib/providers/meta-capi";

export const MONEY_SITE_SOURCE = "primary_money_site";
export const PUBLIC_POSTBACK_SOURCE = "public_postback";
export const MAX_CONVERSION_BODY_BYTES = 32 * 1024;

export type ConversionInput = {
  cid: string;
  event_id: string;
  event_type: string;
  occurred_at: Date;
  value_minor: bigint;
  currency: string;
  transaction_reference?: string;
};

export type ConversionPayload = Record<string, unknown>;

export type PublicPostbackMetadata = {
  fbp?: string;
  fbc?: string;
  eventSourceUrl?: string;
  metaEventName?: string;
};

export type PublicPostbackInput = {
  cid: string;
  eventType: string;
  eventId: string;
  occurredAt: Date;
  valueMinor: bigint;
  currency?: string;
  transactionReference?: string;
  metadata?: PublicPostbackMetadata;
};

export function hasValidBearerSecret(authorization: string | null, expected: string | undefined): boolean {
  if (expected === undefined || authorization === null || !authorization.startsWith("Bearer ")) {
    return false;
  }

  const supplied = Buffer.from(authorization.slice("Bearer ".length), "utf8");
  const configured = Buffer.from(expected, "utf8");
  return supplied.length === configured.length && timingSafeEqual(supplied, configured);
}

function requiredString(payload: ConversionPayload, key: string, maxLength: number): string | undefined {
  const value = payload[key];
  return typeof value === "string" && value.length > 0 && value.length <= maxLength ? value : undefined;
}

export function parseConversionPayload(payload: unknown): ConversionInput {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Conversion body must be a JSON object.");
  }

  const body = payload as ConversionPayload;
  const cid = requiredString(body, "cid", 256);
  const eventId = requiredString(body, "event_id", 256);
  const eventType = requiredString(body, "event_type", 64);
  const occurredAtRaw = requiredString(body, "occurred_at", 64);
  const currency = requiredString(body, "currency", 3)?.toUpperCase();
  const rawValue = body.value_minor;
  const transactionReference = body.transaction_reference;

  if (cid === undefined || eventId === undefined || eventType === undefined || occurredAtRaw === undefined) {
    throw new Error("cid, event_id, event_type, and occurred_at are required.");
  }
  if (currency === undefined || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error("currency must be a three-letter ISO code.");
  }
  if (
    typeof rawValue !== "number" &&
    typeof rawValue !== "string" &&
    typeof rawValue !== "bigint"
  ) {
    throw new Error("value_minor must be a non-negative integer.");
  }

  let valueMinor: bigint;
  try {
    valueMinor = BigInt(rawValue);
  } catch {
    throw new Error("value_minor must be a non-negative integer.");
  }
  if (valueMinor < BigInt(0) || (typeof rawValue === "number" && !Number.isSafeInteger(rawValue))) {
    throw new Error("value_minor must be a non-negative integer.");
  }

  const occurredAt = new Date(occurredAtRaw);
  if (Number.isNaN(occurredAt.getTime())) {
    throw new Error("occurred_at must be a valid ISO timestamp.");
  }
  if (transactionReference !== undefined && (typeof transactionReference !== "string" || transactionReference.length > 256)) {
    throw new Error("transaction_reference must be a string of 256 characters or fewer.");
  }

  return {
    cid,
    event_id: eventId,
    event_type: eventType,
    occurred_at: occurredAt,
    value_minor: valueMinor,
    currency,
    ...(transactionReference === undefined ? {} : { transaction_reference: transactionReference }),
  };
}

function parseDecimalToMinorUnits(rawValue: string, currency: string | undefined): bigint {
  const [wholePart, fractionPart] = rawValue.split(".");
  if (currency !== undefined && ZERO_DECIMAL_CURRENCIES.has(currency)) {
    const firstDigit = Number(fractionPart[0] ?? "0");
    const whole = BigInt(wholePart);
    return firstDigit >= 5 ? whole + BigInt(1) : whole;
  }
  const padded = fractionPart.padEnd(3, "0");
  const cents = BigInt(padded.slice(0, 2));
  const roundDigit = Number(padded[2]);
  return BigInt(wholePart) * BigInt(100) + cents + (roundDigit >= 5 ? BigInt(1) : BigInt(0));
}

export function clickIdLookupCandidates(cid: string): string[] {
  return cid.startsWith("trk_") ? [cid] : [cid, `trk_${cid}`];
}

export function publicPostbackEventId(
  clickId: string,
  eventType: string,
  transactionReference?: string,
): string {
  return `postback:${clickId}:${transactionReference ?? eventType}`;
}

export function parsePublicPostback(url: URL, now = new Date()): PublicPostbackInput {
  const cid = (url.searchParams.get("cid") ?? url.searchParams.get("cnv_id"))?.trim();
  const rawEventType = (
    url.searchParams.get("et")
    ?? url.searchParams.get("cnv_status")
    ?? url.searchParams.get("event")
  )?.trim();
  const eventType = (rawEventType ?? "conversion").toLowerCase();
  const transactionId = url.searchParams.get("txid")?.trim();
  const rawValueMinor = url.searchParams.get("value_minor");
  const rawPayoutOrValue = url.searchParams.get("payout") ?? url.searchParams.get("value");
  const currency = (url.searchParams.get("currency") ?? url.searchParams.get("cnv_currency"))?.trim().toUpperCase();
  const rawFbp = url.searchParams.get("fbp")?.trim();
  const rawFbc = url.searchParams.get("fbc")?.trim();
  const rawSrcUrl = url.searchParams.get("src_url")?.trim();

  if (cid === undefined || cid.length === 0 || cid.length > 256) {
    throw new Error("cid is required.");
  }
  if (!/^[a-z0-9][a-z0-9._:-]{0,63}$/i.test(eventType)) {
    throw new Error("et must contain only letters, numbers, dots, underscores, colons, or hyphens.");
  }
  if (transactionId !== undefined && (transactionId.length === 0 || transactionId.length > 256)) {
    throw new Error("txid must contain between 1 and 256 characters.");
  }
  if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) {
    throw new Error("currency must be a three-letter ISO code.");
  }

  let valueMinor = BigInt(0);
  if (rawValueMinor !== null) {
    const trimmed = rawValueMinor.trim();
    if (!/^\d{1,18}$/.test(trimmed)) {
      throw new Error("value_minor must be a non-negative integer.");
    }
    valueMinor = BigInt(trimmed);
  } else if (rawPayoutOrValue !== null) {
    const trimmed = rawPayoutOrValue.trim();
    if (/^\d{1,18}$/.test(trimmed)) {
      valueMinor = BigInt(trimmed);
    } else if (/^\d{1,15}\.\d{1,6}$/.test(trimmed)) {
      valueMinor = parseDecimalToMinorUnits(trimmed, currency);
    } else {
      throw new Error("payout or value must be a non-negative integer or decimal amount.");
    }
  }

  const metadata: PublicPostbackMetadata = {};
  if (rawEventType !== undefined && rawEventType.length > 0) {
    metadata.metaEventName = rawEventType;
  }
  if (rawFbp !== undefined && rawFbp.length > 0 && rawFbp.length <= 128 && !/[\r\n]/.test(rawFbp)) {
    metadata.fbp = rawFbp;
  }
  if (rawFbc !== undefined && rawFbc.length > 0 && rawFbc.length <= 256 && !/[\r\n]/.test(rawFbc)) {
    metadata.fbc = rawFbc;
  }
  if (rawSrcUrl !== undefined && rawSrcUrl.length > 0 && rawSrcUrl.length <= 1000) {
    try {
      const parsedSrcUrl = new URL(rawSrcUrl);
      if (parsedSrcUrl.protocol === "http:" || parsedSrcUrl.protocol === "https:") {
        metadata.eventSourceUrl = parsedSrcUrl.toString();
      }
    } catch {
      // Ignore malformed source URLs rather than dropping an attributed conversion.
    }
  }

  return {
    cid,
    eventType,
    eventId: publicPostbackEventId(cid, eventType, transactionId),
    occurredAt: now,
    valueMinor,
    ...(currency === undefined ? {} : { currency }),
    ...(transactionId === undefined ? {} : { transactionReference: transactionId }),
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  };
}

export function hashConversionPayload(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function getPostbackDestination(configuration: unknown): string | undefined {
  if (configuration === null || typeof configuration !== "object" || Array.isArray(configuration)) {
    return undefined;
  }
  const record = configuration as Record<string, unknown>;
  const destination = record.postbackUrl ?? record.endpoint;
  return typeof destination === "string" && /^https?:\/\//.test(destination) ? destination : undefined;
}

export type ConversionPostbackDefinition = {
  id: string;
  eventValues: string[];
  sendPostbackToTrafficSource: boolean;
};

const META_PIXEL_ID_PATTERN = /^\d{5,25}$/;
const META_GRAPH_API_VERSION = "v21.0";

/** Resolve the one configured destination for an event, preserving legacy single-URL configurations. */
export function getConversionPostbackDestination(
  configuration: unknown,
  eventType: string,
  definitions: readonly ConversionPostbackDefinition[],
): string | undefined {
  if (configuration === null || typeof configuration !== "object" || Array.isArray(configuration)) return undefined;
  const record = configuration as Record<string, unknown>;
  if (typeof record.pixelId === "string" && META_PIXEL_ID_PATTERN.test(record.pixelId.trim())) {
    return `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${record.pixelId.trim()}/events`;
  }
  if (record.postbackMode !== "per_event") return getPostbackDestination(configuration);
  if (!Array.isArray(record.eventPostbacks)) return undefined;

  const normalizedEventType = eventType.trim().toLowerCase();
  const matches = definitions.filter((definition) => definition.sendPostbackToTrafficSource
    && definition.eventValues.some((value) => value.trim().toLowerCase() === normalizedEventType));
  if (matches.length !== 1) return undefined;
  const mapping = record.eventPostbacks.find((entry) => entry !== null && typeof entry === "object"
    && !Array.isArray(entry) && (entry as Record<string, unknown>).customConversionId === matches[0].id);
  if (mapping === undefined || mapping === null || typeof mapping !== "object" || Array.isArray(mapping)) return undefined;
  const destination = (mapping as Record<string, unknown>).url;
  return typeof destination === "string" && /^https?:\/\//.test(destination) ? destination : undefined;
}

/** Setup-test clicks verify attribution only and must never reach a real provider. */
export function isSetupTestClick(tokens: unknown): boolean {
  return tokens !== null && typeof tokens === "object" && !Array.isArray(tokens)
    && (tokens as Record<string, unknown>)._setupTest === true;
}
