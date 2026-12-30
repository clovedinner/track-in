import { prisma } from "@/lib/database/prisma";
import { clientRateLimitKey, createRateLimiter } from "@/lib/http/rate-limit";
import { getCorrelationId } from "@/lib/observability/correlation-id";
import { logger } from "@/lib/observability/logger";

const PIXEL = Uint8Array.from(Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64"));
const landRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 600 });

function pixelResponse(correlationId: string): Response {
  return new Response(PIXEL, {
    status: 200,
    headers: {
      "cache-control": "no-store, max-age=0",
      "content-type": "image/gif",
      "x-request-id": correlationId,
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const correlationId = getCorrelationId(request);
  const limit = landRateLimiter.check(clientRateLimitKey(request));
  if (!limit.allowed) {
    logger.warn("tracking.land_rate_limited", {
      correlationId,
      retryAfterSeconds: limit.retryAfterSeconds,
    });
    return new Response("Too many requests.", {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(limit.retryAfterSeconds),
        "x-request-id": correlationId,
      },
    });
  }

  const url = new URL(request.url);
  const cid = url.searchParams.get("cid")?.trim();
  if (!cid || cid.length === 0 || cid.length > 256) {
    return pixelResponse(correlationId);
  }

  try {
    await prisma.click.updateMany({
      where: { clickId: cid, landedAt: null },
      data: { landedAt: new Date() },
    });
  } catch (error) {
    logger.error("tracking.land_update_failed", {
      correlationId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  return pixelResponse(correlationId);
}
