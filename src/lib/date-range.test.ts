import { describe, expect, it } from "vitest";

import { formatDateYmdInTimezone, resolveDateRange, shiftYmd } from "./date-range";

describe("date range presets", () => {
  const fixedNow = new Date("2026-10-15T18:30:00.000Z");

  it("formats local YYYY-MM-DD in non-UTC timezones", () => {
    // 18:30 UTC on Oct 15 is 01:30 on Oct 16 in Asia/Jakarta (UTC+7)
    expect(formatDateYmdInTimezone(fixedNow, "UTC")).toBe("2026-10-15");
    expect(formatDateYmdInTimezone(fixedNow, "Asia/Jakarta")).toBe("2026-10-16");
  });

  it("shifts calendar dates safely across month boundaries", () => {
    expect(shiftYmd("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftYmd("2026-10-15", -6)).toBe("2026-10-09");
  });

  it("defaults to Today in the user's configured timezone", () => {
    const resolved = resolveDateRange({}, "Asia/Jakarta", { now: fixedNow });
    expect(resolved.preset).toBe("today");
    expect(resolved.fromInput).toBe("2026-10-16");
    expect(resolved.toInput).toBe("2026-10-16");
    expect(resolved.from?.toISOString()).toBe("2026-10-15T17:00:00.000Z");
    expect(resolved.to?.toISOString()).toBe("2026-10-16T17:00:00.000Z");
  });

  it("supports yesterday, 7d, 30d, all, and custom ranges", () => {
    expect(resolveDateRange({ range: "yesterday" }, "UTC", { now: fixedNow })).toMatchObject({
      preset: "yesterday",
      fromInput: "2026-10-14",
      toInput: "2026-10-14",
    });
    expect(resolveDateRange({ range: "7d" }, "UTC", { now: fixedNow })).toMatchObject({
      preset: "7d",
      fromInput: "2026-10-09",
      toInput: "2026-10-15",
    });
    expect(resolveDateRange({ range: "30d" }, "UTC", { now: fixedNow })).toMatchObject({
      preset: "30d",
      fromInput: "2026-09-16",
      toInput: "2026-10-15",
    });
    expect(resolveDateRange({ range: "all" }, "UTC", { now: fixedNow })).toMatchObject({
      preset: "all",
      from: undefined,
      to: undefined,
    });
    expect(resolveDateRange({ from: "2026-10-01", to: "2026-10-05" }, "UTC", { now: fixedNow })).toMatchObject({
      preset: "custom",
      fromInput: "2026-10-01",
      toInput: "2026-10-05",
    });
  });
});
