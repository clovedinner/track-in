export type CachedSessionUser = {
  id: string;
  email: string;
  createdAt: Date;
  accountStatus: "payment_required" | "active" | "past_due" | "suspended" | "canceled";
  timezone: string;
};

type CacheEntry = {
  value: CachedSessionUser;
  expiresAt: number;
};

const DEFAULT_TTL_MS = 30_000;
const MAX_ENTRIES = 1_000;

const globalCache = globalThis as unknown as {
  __trackInSessionUserCache?: Map<string, CacheEntry>;
};

function store(): Map<string, CacheEntry> {
  if (!globalCache.__trackInSessionUserCache) {
    globalCache.__trackInSessionUserCache = new Map();
  }
  return globalCache.__trackInSessionUserCache;
}

function pruneIfNeeded(map: Map<string, CacheEntry>, now: number): void {
  if (map.size < MAX_ENTRIES) return;
  for (const [key, entry] of map) {
    if (entry.expiresAt <= now) map.delete(key);
  }
  if (map.size >= MAX_ENTRIES) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
}

export async function getCachedSessionUser(
  userId: string,
  loader: () => Promise<CachedSessionUser | null>,
  options: { ttlMs?: number; now?: () => number } = {},
): Promise<CachedSessionUser | null> {
  const now = options.now ? options.now() : Date.now();
  const map = store();
  const cached = map.get(userId);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const loaded = await loader();
  if (!loaded) {
    map.delete(userId);
    return null;
  }

  pruneIfNeeded(map, now);
  map.set(userId, { value: loaded, expiresAt: now + (options.ttlMs ?? DEFAULT_TTL_MS) });
  return loaded;
}

export function invalidateUserCache(userId?: string): void {
  const map = store();
  if (!userId) {
    map.clear();
    return;
  }
  map.delete(userId);
}

export function clearUserCache(): void {
  invalidateUserCache();
}
