import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearUserCache,
  getCachedSessionUser,
  invalidateUserCache,
  type CachedSessionUser,
} from "./user-cache";

const sampleUser: CachedSessionUser = {
  id: "user-1",
  email: "operator@example.com",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  accountStatus: "active",
  timezone: "UTC",
};

const otherUser: CachedSessionUser = {
  id: "user-2",
  email: "second@example.com",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
  accountStatus: "payment_required",
  timezone: "Asia/Jakarta",
};

describe("session user cache", () => {
  beforeEach(() => clearUserCache());

  it("caches session user lookups within TTL and refreshes after expiry", async () => {
    let clock = 1_000;
    const loader = vi.fn().mockResolvedValue(sampleUser);

    const first = await getCachedSessionUser("user-1", loader, { ttlMs: 5_000, now: () => clock });
    const second = await getCachedSessionUser("user-1", loader, { ttlMs: 5_000, now: () => clock + 2_000 });
    expect(first).toEqual(sampleUser);
    expect(second).toEqual(sampleUser);
    expect(loader).toHaveBeenCalledTimes(1);

    clock = 7_000;
    const third = await getCachedSessionUser("user-1", loader, { ttlMs: 5_000, now: () => clock });
    expect(third).toEqual(sampleUser);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("never caches null results so newly created or restored users load immediately", async () => {
    const loader = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(sampleUser);

    expect(await getCachedSessionUser("user-1", loader)).toBeNull();
    expect(await getCachedSessionUser("user-1", loader)).toEqual(sampleUser);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("invalidates a single user without evicting other cached users, and clears all when omitted", async () => {
    const loader1 = vi.fn().mockResolvedValue(sampleUser);
    const loader2 = vi.fn().mockResolvedValue(otherUser);

    await getCachedSessionUser("user-1", loader1);
    await getCachedSessionUser("user-2", loader2);

    invalidateUserCache("user-1");

    await getCachedSessionUser("user-1", loader1);
    await getCachedSessionUser("user-2", loader2);
    expect(loader1).toHaveBeenCalledTimes(2);
    expect(loader2).toHaveBeenCalledTimes(1);

    invalidateUserCache();

    await getCachedSessionUser("user-1", loader1);
    await getCachedSessionUser("user-2", loader2);
    expect(loader1).toHaveBeenCalledTimes(3);
    expect(loader2).toHaveBeenCalledTimes(2);
  });
});
