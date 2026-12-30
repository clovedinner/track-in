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
  it("computes click summary (including landedClicks) and grouped delivery counts via $queryRaw", async () => {
    const clickCount = vi.fn();
    const aggregate = vi.fn().mockResolvedValue({ _count: { _all: 3 }, _sum: { valueMinor: BigInt("125000") } });
    const deliveryCount = vi.fn();
    const queryRaw = vi.fn()
      .mockResolvedValueOnce([{ clicks: BigInt(20), landedClicks: BigInt(17) }])
      .mockResolvedValueOnce([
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
        landedClicks: 17,
        conversions: 3,
        revenueMinor: 125000,
        conversionRate: 0.15,
        pendingDeliveries: 3,
        retryingDeliveries: 4,
        permanentlyFailedDeliveries: 5,
      });

    expect(clickCount).not.toHaveBeenCalled();
    expect(aggregate).toHaveBeenCalledWith({
      where: expect.objectContaining({ eventType: "ftd", occurredAt: { gte: from, lt: to } }),
      _count: { _all: true },
      _sum: { valueMinor: true },
    });
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(deliveryCount).not.toHaveBeenCalled();

    const clickSql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(clickSql.strings.join(" ")).toContain("COUNT(*) FILTER (WHERE cl.landed_at IS NOT NULL)");
    expect(clickSql.values).toEqual(expect.arrayContaining([from, to, "campaign-1", "source-1", "owner-1"]));

    const deliverySql = queryRaw.mock.calls[1][0] as Prisma.Sql;
    expect(deliverySql.strings.join(" ")).toContain("GROUP BY op.status");
    expect(deliverySql.values).toEqual(expect.arrayContaining([from, to, "campaign-1", "source-1", "owner-1"]));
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

  it("aggregates campaign daily metrics in PostgreSQL with DATE_TRUNC, landedClicks, and timezone", async () => {
    const clickFindMany = vi.fn();
    const conversionFindMany = vi.fn();
    const queryRaw = vi.fn().mockResolvedValue([
      { date: "2026-10-01", clicks: BigInt(10), landedClicks: BigInt(8), conversions: BigInt(2), revenueMinor: "500" },
      { date: "2026-10-02", clicks: BigInt(4), landedClicks: BigInt(4), conversions: BigInt(0), revenueMinor: "0" },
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
        expect.objectContaining({ date: "2026-10-01", clicks: 10, landedClicks: 8, conversions: 2, conversionRate: 0.2, revenueMinor: 500 }),
        expect.objectContaining({ date: "2026-10-02", clicks: 4, landedClicks: 4, conversions: 0, conversionRate: 0, revenueMinor: 0 }),
      ]);

    expect(clickFindMany).not.toHaveBeenCalled();
    expect(conversionFindMany).not.toHaveBeenCalled();
    expect(queryRaw).toHaveBeenCalledTimes(1);

    const sql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    const text = sql.strings.join(" ");
    expect(text).toContain("DATE_TRUNC('day', cl.clicked_at AT TIME ZONE");
    expect(text).toContain("DATE_TRUNC('day', conv.occurred_at AT TIME ZONE");
    expect(text).toContain("COUNT(*) FILTER (WHERE cl.landed_at IS NOT NULL)");
    expect(text).toContain("GROUP BY 1");
    expect(sql.values).toEqual(expect.arrayContaining(["Asia/Jakarta", "campaign-1", from, to, "owner-1", "ftd"]));
  });

  it("short-circuits overview queries when campaignIds scope is empty or mismatched", async () => {
    const clickCount = vi.fn();
    const aggregate = vi.fn();
    const queryRaw = vi.fn();
    const db = mockDb({ click: { count: clickCount }, conversion: { aggregate }, $queryRaw: queryRaw });

    await expect(getOverviewMetrics({ ownerId: "owner-1", campaignIds: [] }, db)).resolves.toMatchObject({
      clicks: 0,
      landedClicks: 0,
      conversions: 0,
      revenueMinor: 0,
      conversionRate: null,
      pendingDeliveries: 0,
      retryingDeliveries: 0,
      permanentlyFailedDeliveries: 0,
    });
    await expect(getOverviewMetrics({ ownerId: "owner-1", campaignIds: ["campaign-1"], campaignId: "campaign-other" }, db)).resolves.toMatchObject({
      clicks: 0,
      landedClicks: 0,
      conversions: 0,
    });

    expect(clickCount).not.toHaveBeenCalled();
    expect(aggregate).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it("scopes overview queries directly by campaignIds without joining campaigns", async () => {
    const clickCount = vi.fn();
    const aggregate = vi.fn().mockResolvedValue({ _count: { _all: 1 }, _sum: { valueMinor: BigInt("1000") } });
    const queryRaw = vi.fn()
      .mockResolvedValueOnce([{ clicks: BigInt(5), landedClicks: BigInt(4) }])
      .mockResolvedValueOnce([{ status: "pending", count: BigInt(1) }]);
    const db = mockDb({ click: { count: clickCount }, conversion: { aggregate }, $queryRaw: queryRaw });

    await expect(getOverviewMetrics({ ownerId: "owner-1", campaignIds: ["c1", "c2"] }, db)).resolves.toMatchObject({
      clicks: 5,
      landedClicks: 4,
      conversions: 1,
      revenueMinor: 1000,
      pendingDeliveries: 1,
    });

    expect(clickCount).not.toHaveBeenCalled();
    const clickSql = queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(clickSql.strings.join(" ")).not.toContain("JOIN campaigns");
    expect(clickSql.values).toEqual(["c1", "c2"]);

    const deliverySql = queryRaw.mock.calls[1][0] as Prisma.Sql;
    expect(deliverySql.strings.join(" ")).not.toContain("JOIN campaigns");
    expect(deliverySql.values).toEqual(["c1", "c2"]);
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
