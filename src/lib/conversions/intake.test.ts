import { describe, expect, it } from "vitest";

import {
  clickIdLookupCandidates,
  getConversionPostbackDestination,
  getPostbackDestination,
  hasValidBearerSecret,
  isSetupTestClick,
  parseConversionPayload,
  parsePublicPostback,
  publicPostbackEventId,
} from "./intake";

describe("conversion intake", () => {
  it("accepts a valid money-site payload and normalizes currency", () => {
    const result = parseConversionPayload({
      cid: "opaque-click-id",
      event_id: "order-123",
      event_type: "purchase",
      occurred_at: "2026-10-04T00:00:00.000Z",
      value_minor: 500000,
      currency: "idr",
    });

    expect(result.currency).toBe("IDR");
    expect(result.value_minor).toBe(BigInt(500000));
  });

  it("rejects missing or unsafe values", () => {
    expect(() => parseConversionPayload({ cid: "click" })).toThrow();
    expect(() =>
      parseConversionPayload({
        cid: "click",
        event_id: "event",
        event_type: "purchase",
        occurred_at: "2026-10-04T00:00:00.000Z",
        value_minor: -1,
        currency: "IDR",
      }),
    ).toThrow();
  });

  it("compares bearer secrets without accepting a near match", () => {
    expect(hasValidBearerSecret("Bearer test-secret", "test-secret")).toBe(true);
    expect(hasValidBearerSecret("Bearer wrong-secret", "test-secret")).toBe(false);
    expect(hasValidBearerSecret(null, "test-secret")).toBe(false);
  });

  it("accepts only configured HTTP postback destinations", () => {
    expect(getPostbackDestination({ postbackUrl: "https://ads.example.test/conversion" })).toBe(
      "https://ads.example.test/conversion",
    );
    expect(getPostbackDestination({ postbackUrl: "javascript:alert(1)" })).toBeUndefined();
    expect(getPostbackDestination({})).toBeUndefined();
  });

  it("recognizes setup clicks without treating normal token data as setup", () => {
    expect(isSetupTestClick({ _setupTest: true })).toBe(true);
    expect(isSetupTestClick({ ACLID: "source-click" })).toBe(false);
    expect(isSetupTestClick(null)).toBe(false);
  });

  it("parses public registration and FTD events", () => {
    const registration = parsePublicPostback(
      new URL("https://tracker.example.test/postback?cid=click-123&et=reg"),
    );
    const ftd = parsePublicPostback(
      new URL("https://tracker.example.test/postback?cid=click-123&et=ftd&txid=deposit-1&payout=500000&currency=idr"),
    );

    expect(registration.eventId).toBe("postback:click-123:reg");
    expect(ftd.eventId).toBe("postback:click-123:deposit-1");
    expect(ftd.valueMinor).toBe(BigInt(500000));
    expect(ftd.currency).toBe("IDR");
  });

  it("rejects malformed public postback values", () => {
    expect(() => parsePublicPostback(new URL("https://tracker.test/postback?et=reg"))).toThrow();
    expect(() => parsePublicPostback(new URL("https://tracker.test/postback?cid=click&et=ftd&payout=-1"))).toThrow();
  });

  it("captures Meta CAPI metadata (original et casing, fbp, fbc, valid src_url) and ignores invalid src_url", () => {
    const parsed = parsePublicPostback(
      new URL(
        "https://tracker.example.test/postback?cid=click-99&et=CompleteRegistration&txid=tk_abc&fbp=fb.1.1700000000.12345&fbc=fb.1.1700000000.IwAR123&src_url=https%3A%2F%2Foffer.example.com%2Fsignup",
      ),
    );
    expect(parsed.eventType).toBe("completeregistration");
    expect(parsed.metadata).toEqual({
      metaEventName: "CompleteRegistration",
      fbp: "fb.1.1700000000.12345",
      fbc: "fb.1.1700000000.IwAR123",
      eventSourceUrl: "https://offer.example.com/signup",
    });

    const withUnsafeSrc = parsePublicPostback(
      new URL(
        "https://tracker.example.test/postback?cid=click-99&et=Purchase&src_url=javascript:alert(1)",
      ),
    );
    expect(withUnsafeSrc.metadata).toEqual({ metaEventName: "Purchase" });
  });

  it("resolves Meta Graph CAPI endpoint when traffic source configuration has a valid pixelId", () => {
    expect(
      getConversionPostbackDestination({ pixelId: "123456789012345", accessToken: "EAAG..." }, "purchase", []),
    ).toBe("https://graph.facebook.com/v21.0/123456789012345/events");
    expect(
      getConversionPostbackDestination({ pixelId: "not-a-pixel" }, "purchase", []),
    ).toBeUndefined();
  });

  it("converts integer and decimal payout/value as major units while keeping value_minor raw", () => {
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=100&currency=MYR")).valueMinor,
    ).toBe(BigInt(10000));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=10.50&currency=MYR")).valueMinor,
    ).toBe(BigInt(1050));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=10.00&currency=USD")).valueMinor,
    ).toBe(BigInt(1000));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=10.5&currency=MYR")).valueMinor,
    ).toBe(BigInt(1050));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=10.999&currency=USD")).valueMinor,
    ).toBe(BigInt(1100));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=50000.6&currency=IDR")).valueMinor,
    ).toBe(BigInt(50001));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=500000&currency=idr")).valueMinor,
    ).toBe(BigInt(500000));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&payout=0&currency=MYR")).valueMinor,
    ).toBe(BigInt(0));
    expect(
      parsePublicPostback(new URL("https://tracker.test/postback?cid=click-1&et=purchase&value_minor=100&currency=MYR")).valueMinor,
    ).toBe(BigInt(100));
  });

  it("supports S2S query parameter aliases (cnv_id, cnv_status, event, cnv_currency)", () => {
    const parsed = parsePublicPostback(
      new URL("https://tracker.test/postback?cnv_id=click-1&cnv_status=purchase&payout=10&cnv_currency=MYR"),
    );
    expect(parsed.cid).toBe("click-1");
    expect(parsed.eventType).toBe("purchase");
    expect(parsed.valueMinor).toBe(BigInt(1000));
    expect(parsed.currency).toBe("MYR");

    const withEventAlias = parsePublicPostback(
      new URL("https://tracker.test/postback?cnv_id=click-2&event=FirstDeposit&value=25.50&cnv_currency=usd"),
    );
    expect(withEventAlias.cid).toBe("click-2");
    expect(withEventAlias.eventType).toBe("firstdeposit");
    expect(withEventAlias.valueMinor).toBe(BigInt(2550));
    expect(withEventAlias.currency).toBe("USD");
    expect(withEventAlias.metadata?.metaEventName).toBe("FirstDeposit");
  });

  it("rejects negative or malformed decimal payout/value and non-integer value_minor", () => {
    expect(() => parsePublicPostback(new URL("https://tracker.test/postback?cid=click&et=ftd&payout=-1.5"))).toThrow();
    expect(() => parsePublicPostback(new URL("https://tracker.test/postback?cid=click&et=ftd&payout=10.5.2"))).toThrow();
    expect(() => parsePublicPostback(new URL("https://tracker.test/postback?cid=click&et=ftd&payout=abc"))).toThrow();
    expect(() => parsePublicPostback(new URL("https://tracker.test/postback?cid=click&et=ftd&value_minor=10.50"))).toThrow();
  });

  it("builds clickIdLookupCandidates with trk_ fallback for stripped click IDs and canonical public postback event IDs", () => {
    expect(clickIdLookupCandidates("trk_abc123")).toEqual(["trk_abc123"]);
    expect(clickIdLookupCandidates("abc123")).toEqual(["abc123", "trk_abc123"]);

    expect(publicPostbackEventId("trk_abc123", "purchase")).toBe("postback:trk_abc123:purchase");
    expect(publicPostbackEventId("trk_abc123", "purchase", "tx-99")).toBe("postback:trk_abc123:tx-99");
  });
});
