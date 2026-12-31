import { describe, expect, it } from "vitest";

import { formatMinorCurrency } from "./currency";

describe("formatMinorCurrency", () => {
  it("formats 2-decimal currencies from minor units accurately", () => {
    expect(formatMinorCurrency(10000, "MYR")).toBe("100.00 MYR");
    expect(formatMinorCurrency("10000", "MYR")).toBe("100.00 MYR");
    expect(formatMinorCurrency(1050, "MYR")).toBe("10.50 MYR");
    expect(formatMinorCurrency(0, "USD")).toBe("0.00 USD");
    expect(formatMinorCurrency(1234567, "USD")).toBe("12,345.67 USD");
    expect(formatMinorCurrency(5, "eur")).toBe("0.05 EUR");
  });

  it("formats zero-decimal currencies without scaling", () => {
    expect(formatMinorCurrency(500000, "IDR")).toBe("500,000 IDR");
    expect(formatMinorCurrency(BigInt(500000), "idr")).toBe("500,000 IDR");
    expect(formatMinorCurrency("12500", "JPY")).toBe("12,500 JPY");
  });

  it("avoids floating-point drift on large BigInt amounts and handles negatives and unknown codes", () => {
    expect(formatMinorCurrency("123456789012345678", "USD")).toBe("1,234,567,890,123,456.78 USD");
    expect(formatMinorCurrency(-1050, "MYR")).toBe("-10.50 MYR");
    expect(formatMinorCurrency(1000, "USDT")).toBe("10.00 USDT");
  });
});
