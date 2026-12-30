import { describe, expect, it, vi } from "vitest";

import type { OutboxJob } from "@/lib/outbox/worker";
import {
  buildMetaCapiRequest,
  canonicalMetaEventName,
  deliverMetaCapiRequest,
  META_GRAPH_API_VERSION,
  metaCapiEndpoint,
  minorUnitsToMetaValue,
  ZERO_DECIMAL_CURRENCIES,
  type MetaProviderConfiguration,
} from "./meta-capi";

const baseConfig = (overrides: Partial<MetaProviderConfiguration> = {}): MetaProviderConfiguration => ({
  pixelId: "123456789012345",
  accessToken: "EAAB_SUPER_SECRET_TOKEN",
  ...overrides,
});

const baseJob = (overrides: Partial<OutboxJob> = {}): OutboxJob => ({
  id: "job-meta-1",
  attemptCount: 0,
  destination: "https://graph.facebook.com/v21.0/123456789012345/events",
  requestFingerprint: null,
  correlationId: "00000000-0000-4000-8000-000000000001",
  providerId: "meta",
  providerConfiguration: baseConfig(),
  clickTokens: { fbclid: "IwAR1234567890" },
  clickContext: {
    ipAddress: "203.0.113.42",
    userAgent: "Mozilla/5.0 TestBrowser",
    clickedAt: new Date("2026-12-18T10:00:00.000Z"),
    destinationUrl: "https://offer.example.com/landing",
  },
  conversion: {
    eventId: "conv-event-1",
    eventType: "purchase",
    valueMinor: BigInt(1999),
    currency: "USD",
    occurredAt: new Date("2026-12-18T10:05:00.000Z"),
    transactionReference: "tk_shared_event_id_1",
    metadata: {
      fbp: "fb.1.1734516000000.987654321",
      fbc: "fb.1.1734516000000.IwAR_FROM_COOKIE",
      eventSourceUrl: "https://offer.example.com/thank-you",
    },
  },
  ...overrides,
});

describe("meta CAPI provider adapter", () => {
  it("builds the Graph API endpoint with v21.0", () => {
    expect(META_GRAPH_API_VERSION).toBe("v21.0");
    expect(metaCapiEndpoint("123456789012345")).toBe("https://graph.facebook.com/v21.0/123456789012345/events");
  });

  it("converts minor units for 2-decimal and zero-decimal currencies", () => {
    expect(minorUnitsToMetaValue(BigInt(1999), "USD")).toBe(19.99);
    expect(minorUnitsToMetaValue(BigInt(500000), "IDR")).toBe(500000);
    expect(minorUnitsToMetaValue(BigInt(1500), "jpy")).toBe(1500);
    expect(ZERO_DECIMAL_CURRENCIES.has("IDR")).toBe(true);
    expect(ZERO_DECIMAL_CURRENCIES.has("USD")).toBe(false);
  });

  it("resolves canonical Meta event names with mapping, metaEventName, and standard alias precedence", () => {
    expect(canonicalMetaEventName("ftd", "CustomMeta", { ftd: "MappedDeposit" })).toBe("MappedDeposit");
    expect(canonicalMetaEventName("ftd", "CustomMeta")).toBe("CustomMeta");
    expect(canonicalMetaEventName("purchase")).toBe("Purchase");
    expect(canonicalMetaEventName("ftd")).toBe("Purchase");
    expect(canonicalMetaEventName("first_deposit")).toBe("Purchase");
    expect(canonicalMetaEventName("first-deposit")).toBe("Purchase");
    expect(canonicalMetaEventName("registration")).toBe("CompleteRegistration");
    expect(canonicalMetaEventName("completeregistration")).toBe("CompleteRegistration");
    expect(canonicalMetaEventName("signup")).toBe("CompleteRegistration");
    expect(canonicalMetaEventName("lead")).toBe("Lead");
    expect(canonicalMetaEventName("viewcontent")).toBe("ViewContent");
    expect(canonicalMetaEventName("addtocart")).toBe("AddToCart");
    expect(canonicalMetaEventName("initiatecheckout")).toBe("InitiateCheckout");
    expect(canonicalMetaEventName("subscribe")).toBe("Subscribe");
    expect(canonicalMetaEventName("VIPUpgrade")).toBe("VIPUpgrade");
  });

  it("constructs a complete CAPI POST request with Bearer auth, shared event_id, user_data, custom_data, and test_event_code", () => {
    const request = buildMetaCapiRequest(baseConfig({ testEventCode: "TEST12345" }), baseJob());

    expect(request.url).toBe("https://graph.facebook.com/v21.0/123456789012345/events");
    expect(request.method).toBe("POST");
    expect(request.headers).toEqual({
      authorization: "Bearer EAAB_SUPER_SECRET_TOKEN",
      "content-type": "application/json",
    });

    const parsed = JSON.parse(request.body) as {
      test_event_code?: string;
      data: Array<Record<string, unknown>>;
    };
    expect(parsed.test_event_code).toBe("TEST12345");
    expect(parsed.data).toHaveLength(1);
    expect(parsed.data[0]).toEqual({
      event_name: "Purchase",
      event_time: Math.floor(new Date("2026-12-18T10:05:00.000Z").getTime() / 1000),
      event_id: "tk_shared_event_id_1",
      action_source: "website",
      event_source_url: "https://offer.example.com/thank-you",
      user_data: {
        client_ip_address: "203.0.113.42",
        client_user_agent: "Mozilla/5.0 TestBrowser",
        fbp: "fb.1.1734516000000.987654321",
        fbc: "fb.1.1734516000000.IwAR_FROM_COOKIE",
      },
      custom_data: {
        value: 19.99,
        currency: "USD",
      },
    });
  });

  it("synthesizes fbc from click fbclid when metadata.fbc is missing, falls back to eventId/destinationUrl, and omits custom_data for zero value", () => {
    const clickedAt = new Date("2026-12-18T10:00:00.000Z");
    const request = buildMetaCapiRequest(
      baseConfig(),
      baseJob({
        clickContext: { clickedAt, destinationUrl: "https://offer.example.com/landing" },
        conversion: {
          eventId: "fallback-event-id",
          eventType: "registration",
          valueMinor: BigInt(0),
          currency: "IDR",
          occurredAt: new Date("2026-12-18T10:02:00.000Z"),
          transactionReference: null,
          metadata: {},
        },
      }),
    );

    const parsed = JSON.parse(request.body) as { test_event_code?: string; data: Array<Record<string, unknown>> };
    expect(parsed.test_event_code).toBeUndefined();
    expect(parsed.data[0]).toEqual({
      event_name: "CompleteRegistration",
      event_time: Math.floor(new Date("2026-12-18T10:02:00.000Z").getTime() / 1000),
      event_id: "fallback-event-id",
      action_source: "website",
      event_source_url: "https://offer.example.com/landing",
      user_data: {
        fbc: `fb.1.${clickedAt.getTime()}.IwAR1234567890`,
      },
    });
  });

  it("marks 2xx responses as delivered with events_received summary", async () => {
    const request = buildMetaCapiRequest(baseConfig(), baseJob());
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ events_received: 1, messages: [] }), { status: 200 }),
    );

    const result = await deliverMetaCapiRequest(request, fetchImpl);
    expect(result).toEqual({
      outcome: "delivered",
      responseStatus: 200,
      responseSummary: "Meta CAPI accepted event (events_received=1).",
    });
  });

  it.each([
    [429, { error: { code: 4, message: "Rate limit" } }, "transient"],
    [500, { error: { code: 2, message: "Temporary error" } }, "transient"],
    [400, { error: { code: 613, message: "Calls to this api have exceeded the rate limit" } }, "transient"],
    [400, { error: { code: 190, message: "Invalid OAuth 2.0 Access Token EAAB_SUPER_SECRET_TOKEN" } }, "permanent"],
    [403, { error: { code: 10, message: "Permission denied" } }, "permanent"],
  ])("classifies HTTP %s (%j) as %s without leaking accessToken", async (status, payload, expectedKind) => {
    const request = buildMetaCapiRequest(baseConfig(), baseJob());
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify(payload), { status }),
    );

    const result = await deliverMetaCapiRequest(request, fetchImpl);
    expect(result).toMatchObject({
      outcome: "failed",
      kind: expectedKind,
      responseStatus: status,
    });
    expect(JSON.stringify(result)).not.toContain("EAAB_SUPER_SECRET_TOKEN");
  });

  it("classifies network and abort errors as transient without leaking secrets", async () => {
    const request = buildMetaCapiRequest(baseConfig(), baseJob());
    const networkFail = vi.fn<typeof fetch>(async () => {
      throw new Error("ECONNRESET EAAB_SUPER_SECRET_TOKEN");
    });
    const networkResult = await deliverMetaCapiRequest(request, networkFail);
    expect(networkResult).toEqual({
      outcome: "failed",
      kind: "transient",
      error: "Meta CAPI network request failed.",
    });

    const timeoutFail = vi.fn<typeof fetch>(async () => {
      const error = new Error("Aborted");
      error.name = "AbortError";
      throw error;
    });
    const timeoutResult = await deliverMetaCapiRequest(request, timeoutFail);
    expect(timeoutResult).toEqual({
      outcome: "failed",
      kind: "transient",
      error: "Meta CAPI request timed out.",
    });
  });
});
