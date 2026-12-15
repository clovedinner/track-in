import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearCampaignCache,
  getCachedActiveCampaignBySlug,
  getCachedActiveDirectCampaign,
  invalidateCampaignCache,
  type CachedTrackingCampaign,
} from "./campaign-cache";

const sampleCampaign: CachedTrackingCampaign = {
  id: "camp-1",
  slug: "summer-launch",
  trackingMode: "redirect",
  destinationUrl: "https://offer.example.com/",
  offerId: "offer-1",
  trafficSourceId: "ts-1",
  allowedTrackingParameters: ["clickid"],
  trafficSource: { configuration: {} },
};

describe("campaign tracking cache", () => {
  beforeEach(() => clearCampaignCache());

  it("caches active campaign lookups by slug within TTL and refreshes after expiry", async () => {
    let clock = 1_000;
    const loader = vi.fn().mockResolvedValue(sampleCampaign);

    const first = await getCachedActiveCampaignBySlug("summer-launch", loader, { ttlMs: 5_000, now: () => clock });
    const second = await getCachedActiveCampaignBySlug("SUMMER-LAUNCH", loader, { ttlMs: 5_000, now: () => clock + 2_000 });
    expect(first).toEqual(sampleCampaign);
    expect(second).toEqual(sampleCampaign);
    expect(loader).toHaveBeenCalledTimes(1);

    clock = 7_000;
    await getCachedActiveCampaignBySlug("summer-launch", loader, { ttlMs: 5_000, now: () => clock });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not cache missing/inactive campaigns so newly activated campaigns work immediately", async () => {
    const loader = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(sampleCampaign);

    expect(await getCachedActiveCampaignBySlug("summer-launch", loader)).toBeNull();
    expect(await getCachedActiveCampaignBySlug("summer-launch", loader)).toEqual(sampleCampaign);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("invalidates entries by campaignId, trafficSourceId, or offerId", async () => {
    const slugLoader = vi.fn().mockResolvedValue(sampleCampaign);
    const directLoader = vi.fn().mockResolvedValue({ ...sampleCampaign, trackingMode: "direct" });

    await getCachedActiveCampaignBySlug("summer-launch", slugLoader);
    await getCachedActiveDirectCampaign("camp-1", "offer-1", directLoader);

    invalidateCampaignCache({ offerId: "offer-1" });

    await getCachedActiveCampaignBySlug("summer-launch", slugLoader);
    await getCachedActiveDirectCampaign("camp-1", "offer-1", directLoader);
    expect(slugLoader).toHaveBeenCalledTimes(2);
    expect(directLoader).toHaveBeenCalledTimes(2);
  });
});
