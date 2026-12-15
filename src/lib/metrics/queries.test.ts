import { describe, expect, it, vi } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import { getCampaignDailyMetrics, getOverviewMetrics, type DashboardDb } from "./queries";

function mockDb(overrides: Partial<Record<keyof DashboardDb, unknown>> = {}): DashboardDb {
  return {
    click: { count: vi.fn(), findMany: vi.fn(), ...((overrides.click ?? {}) as object) },
    conversion: { aggregate: vi.fn(), findMany: vi.fn(), ...((overrides.conversion ?? {}) as object) },
    outboundPostback: { count: vi.fn(), ...((overrides.outboundPostback ?? {}) as object) },
    ...(overrides.$queryRaw !== undefined ? { $queryRaw: overrides.$queryRaw } : {}),
  } as unknown as DashboardDb;
}

describe("dashboard metric queries", () => {
  it("groups outbound delivery counts via a single $queryRaw call when available", async () => {
    const clickCount = vi.fn().mockResolvedValue(20);
    const aggregate = vi.fn().mockResolvedValue({ _count: { _all: 3 }, _sum: { valueMinor: BigInt("125000") } });
    const deliveryCount = vi.fn();
    const queryRaw = vi.fn().mockResolvedValue([
      { status: "pending", count: BigInt(2) },
      { status: "processing", count: BigInt(1) },
      { status: "retryable_failed", count: BigInt(4) },
      { status: "permanently_failed", count: BigInt(5) },
    ]);
    const db = mockDb({
      click: { count: clickCount },
      conversion: { aggregate },
      outboundPostback: { count: deliveryCount },
      $queryRaw: queryRaw,
    });
    const from = new Date("2026-10-01T00:00:00Z");
    const to = new Date("2026-10-02T00:00:00Z");

    await expect(getOverviewMetrics({ ownerId: "owner-1", from, to, campaignId: "campaign-1", trafficSourceId: "source-1", eventType: "ftd" }, db))
      .resolves.toMatchObject({
        clicks: 20,
        conversions: 3,
        revenueMinor: 125000,
        conversionRate: 0.15,
        pendingDeliveries: 3,
        retryingDeliveries: 4,
        permanentlyFailedDeliveries: 5,
      });

    expect(clickCount).toHaveBeenCalledWith({
      where: expect.objectContaining({
        campaignId: "campaign-1",
        trafficSourceId: "source-1",
        clickedAt: { gte: from, lt: to },
        campaign: { ownerId: "owner-1" },
      }),
    });
    expect(aggregate).toHaveBeenCalledWith({
      where: expect.objectContaining({ eventType: "ftd", occurredAt: { gte: from, lt: to } }),
      _count: { _all: true },
      _sum: { valueMinor: true },
    });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(deliveryCount).not.toHaveBeenCalled();

    const sql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(sql.strings.join(" ")).toContain("GROUP BY op.status");
    expect(sql.values).toEqual(expect.arrayContaining([from, to, "campaign-1", "source-1", "owner-1"]));
  });

  it("falls back to outboundPostback.count when $queryRaw is unavailable", async () => {
    const clickCount = vi.fn().mockResolvedValue(20);
    const aggregate = vi.fn().mockResolvedValue({ _count: { _all: 3 }, _sum: { valueMinor: BigInt("125000") } });
    const deliveryCount = vi.fn().mockResolvedValue(1);
    const db = mockDb({
      click: { count: clickCount },
      conversion: { aggregate },
      outboundPostback: { count: deliveryCount },
    });
    const from = new Date("2026-10-01T00:00:00Z");
    const to = new Date("2026-10-02T00:00:00Z");

    await expect(getOverviewMetrics({ from, to, campaignId: "campaign-1", trafficSourceId: "source-1", eventType: "ftd" }, db))
      .resolves.toMatchObject({ clicks: 20, conversions: 3, revenueMinor: 125000, conversionRate: 0.15, pendingDeliveries: 1, retryingDeliveries: 1, permanentlyFailedDeliveries: 1 });

    expect(deliveryCount).toHaveBeenCalledTimes(3);
  });

  it("aggregates campaign daily metrics in PostgreSQL with DATE_TRUNC and timezone", async () => {
    const clickFindMany = vi.fn();
    const conversionFindMany = vi.fn();
    const queryRaw = vi.fn().mockResolvedValue([
      { date: "2026-10-01", clicks: BigInt(10), conversions: BigInt(2), revenueMinor: "500" },
      { date: "2026-10-02", clicks: BigInt(4), conversions: BigInt(0), revenueMinor: "0" },
    ]);
    const db = mockDb({
      click: { findMany: clickFindMany },
      conversion: { findMany: conversionFindMany },
      $queryRaw: queryRaw,
    });
    const from = new Date("2026-09-30T17:00:00Z");
    const to = new Date("2026-10-02T17:00:00Z");

    await expect(getCampaignDailyMetrics("campaign-1", { from, to, timezone: "Asia/Jakarta", eventType: "ftd", ownerId: "owner-1" }, db))
      .resolves.toEqual([
        expect.objectContaining({ date: "2026-10-01", clicks: 10, conversions: 2, conversionRate: 0.2, revenueMinor: 500 }),
        expect.objectContaining({ date: "2026-10-02", clicks: 4, conversions: 0, conversionRate: 0, revenueMinor: 0 }),
      ]);

    expect(clickFindMany).not.toHaveBeenCalled();
    expect(conversionFindMany).not.toHaveBeenCalled();
    expect(queryRaw).toHaveBeenCalledTimes(1);

    const sql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    const text = sql.strings.join(" ");
    expect(text).toContain("DATE_TRUNC('day', cl.clicked_at AT TIME ZONE");
    expect(text).toContain("DATE_TRUNC('day', conv.occurred_at AT TIME ZONE");
    expect(text).toContain("GROUP BY 1");
    expect(sql.values).toEqual(expect.arrayContaining(["Asia/Jakarta", "campaign-1", from, to, "owner-1", "ftd"]));
  });

  it("defaults invalid or missing campaign daily timezone to UTC", async () => {
    const queryRaw = vi.fn().mockResolvedValue([]);
    const db = mockDb({ $queryRaw: queryRaw });

    await expect(getCampaignDailyMetrics("campaign-1", { timezone: "Not/A_Timezone" }, db)).resolves.toEqual([]);

    const sql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(sql.values).toContain("UTC");
    expect(sql.values).not.toContain("Not/A_Timezone");
  });
});
