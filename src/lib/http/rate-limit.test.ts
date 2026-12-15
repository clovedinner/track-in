import { describe, expect, it } from "vitest";

import { clientRateLimitKey, createRateLimiter } from "./rate-limit";

describe("in-memory rate limiter", () => {
  it("allows requests within the window and blocks above the threshold until reset", () => {
    const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2 });
    expect(limiter.check("1.2.3.4", 1_000)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    expect(limiter.check("1.2.3.4", 2_000)).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
    expect(limiter.check("1.2.3.4", 3_000)).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 8 });
    expect(limiter.check("1.2.3.4", 11_001)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
  });

  it("extracts client IP from forwarded headers safely", () => {
    const req = new Request("https://trc01.trakio.org/postback", {
      headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
    });
    expect(clientRateLimitKey(req)).toBe("203.0.113.5");
  });
});
