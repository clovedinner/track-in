export type CachedTrackingCampaign = {
  id: string;
  slug: string;
  trackingMode: string;
  destinationUrl: string;
  offerId: string | null;
  trafficSourceId: string | null;
  allowedTrackingParameters: unknown;
  trafficSource: { configuration: unknown } | null;
};

type CacheEntry = {
  value: CachedTrackingCampaign;
  expiresAt: number;
};

type CampaignCacheStore = {
  bySlug: Map<string, CacheEntry>;
  byDirect: Map<string, CacheEntry>;
};

const DEFAULT_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 2_000;

const globalCache = globalThis as unknown as {
  __trackInCampaignCache?: CampaignCacheStore;
};

function store(): CampaignCacheStore {
  if (!globalCache.__trackInCampaignCache) {
    globalCache.__trackInCampaignCache = {
      bySlug: new Map(),
      byDirect: new Map(),
    };
  }
  return globalCache.__trackInCampaignCache;
}

function pruneIfNeeded(map: Map<string, CacheEntry>, now: number) {
  if (map.size < MAX_CACHE_ENTRIES) return;
  for (const [key, entry] of map) {
    if (entry.expiresAt <= now) map.delete(key);
  }
  if (map.size >= MAX_CACHE_ENTRIES) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
}

export async function getCachedActiveCampaignBySlug(
  slug: string,
  loader: () => Promise<CachedTrackingCampaign | null>,
  options: { ttlMs?: number; now?: () => number } = {},
): Promise<CachedTrackingCampaign | null> {
  const now = options.now ? options.now() : Date.now();
  const key = slug.toLowerCase();
  const { bySlug } = store();
  const cached = bySlug.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const loaded = await loader();
  if (!loaded) {
    bySlug.delete(key);
    return null;
  }

  pruneIfNeeded(bySlug, now);
  bySlug.set(key, { value: loaded, expiresAt: now + (options.ttlMs ?? DEFAULT_TTL_MS) });
  return loaded;
}

export async function getCachedActiveDirectCampaign(
  campaignId: string,
  offerId: string | null,
  loader: () => Promise<CachedTrackingCampaign | null>,
  options: { ttlMs?: number; now?: () => number } = {},
): Promise<CachedTrackingCampaign | null> {
  const now = options.now ? options.now() : Date.now();
  const key = `${campaignId}:${offerId ?? ""}`;
  const { byDirect } = store();
  const cached = byDirect.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const loaded = await loader();
  if (!loaded) {
    byDirect.delete(key);
    return null;
  }

  pruneIfNeeded(byDirect, now);
  byDirect.set(key, { value: loaded, expiresAt: now + (options.ttlMs ?? DEFAULT_TTL_MS) });
  return loaded;
}

export function invalidateCampaignCache(scope?: {
  campaignId?: string;
  slug?: string;
  trafficSourceId?: string;
  offerId?: string;
}): void {
  const { bySlug, byDirect } = store();
  if (!scope || (!scope.campaignId && !scope.slug && !scope.trafficSourceId && !scope.offerId)) {
    bySlug.clear();
    byDirect.clear();
    return;
  }

  const slugLower = scope.slug?.toLowerCase();
  for (const [key, entry] of bySlug) {
    if (
      (scope.campaignId && entry.value.id === scope.campaignId) ||
      (slugLower && key === slugLower) ||
      (scope.trafficSourceId && entry.value.trafficSourceId === scope.trafficSourceId) ||
      (scope.offerId && entry.value.offerId === scope.offerId)
    ) {
      bySlug.delete(key);
    }
  }
  for (const [key, entry] of byDirect) {
    if (
      (scope.campaignId && entry.value.id === scope.campaignId) ||
      (slugLower && entry.value.slug.toLowerCase() === slugLower) ||
      (scope.trafficSourceId && entry.value.trafficSourceId === scope.trafficSourceId) ||
      (scope.offerId && entry.value.offerId === scope.offerId)
    ) {
      byDirect.delete(key);
    }
  }
}

export function clearCampaignCache(): void {
  invalidateCampaignCache();
}
