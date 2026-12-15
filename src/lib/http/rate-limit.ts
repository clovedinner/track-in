type WindowBucket = {
  startedAt: number;
  count: number;
};

export type RateLimitOptions = {
  windowMs: number;
  maxRequests: number;
  maxKeys?: number;
};

export type RateLimiter = {
  check: (key: string, now?: number) => { allowed: boolean; remaining: number; retryAfterSeconds: number };
  reset: () => void;
};

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const buckets = new Map<string, WindowBucket>();
  const maxKeys = options.maxKeys ?? 10_000;

  return {
    check(key: string, now = Date.now()) {
      const current = buckets.get(key);
      if (!current || now - current.startedAt >= options.windowMs) {
        if (buckets.size >= maxKeys) {
          for (const [entryKey, bucket] of buckets) {
            if (now - bucket.startedAt >= options.windowMs) buckets.delete(entryKey);
          }
          if (buckets.size >= maxKeys) {
            const oldest = buckets.keys().next().value;
            if (oldest !== undefined) buckets.delete(oldest);
          }
        }
        buckets.set(key, { startedAt: now, count: 1 });
        return { allowed: true, remaining: Math.max(0, options.maxRequests - 1), retryAfterSeconds: 0 };
      }

      current.count += 1;
      if (current.count > options.maxRequests) {
        const remainingMs = Math.max(1_000, options.windowMs - (now - current.startedAt));
        return { allowed: false, remaining: 0, retryAfterSeconds: Math.ceil(remainingMs / 1_000) };
      }

      return { allowed: true, remaining: Math.max(0, options.maxRequests - current.count), retryAfterSeconds: 0 };
    },
    reset() {
      buckets.clear();
    },
  };
}

export function clientRateLimitKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}
