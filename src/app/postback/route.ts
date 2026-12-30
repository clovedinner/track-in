import { Prisma } from "@/generated/prisma/client";

import { prisma } from "@/lib/database/prisma";
import { clientRateLimitKey, createRateLimiter } from "@/lib/http/rate-limit";
import { getCorrelationId } from "@/lib/observability/correlation-id";
import { logger } from "@/lib/observability/logger";
import {
  clickIdLookupCandidates,
  getConversionPostbackDestination,
  hashConversionPayload,
  isSetupTestClick,
  parsePublicPostback,
  PUBLIC_POSTBACK_SOURCE,
  publicPostbackEventId,
} from "@/lib/conversions/intake";

const PIXEL = Uint8Array.from(Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64"));
const postbackRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 300 });

function pixelResponse(correlationId: string, status = 200): Response {
  return new Response(PIXEL, {
    status,
    headers: {
      "cache-control": "no-store, max-age=0",
      "content-type": "image/gif",
      "x-request-id": correlationId,
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const correlationId = getCorrelationId(request);
  const limit = postbackRateLimiter.check(clientRateLimitKey(request));
  if (!limit.allowed) {
    logger.warn("public_postback.rate_limited", {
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

  let input;
  try {
    input = parsePublicPostback(url);
  } catch {
    return pixelResponse(correlationId, 400);
  }

  try {
    const cidCandidates = clickIdLookupCandidates(input.cid);
    const eventIdCandidates = cidCandidates.map((candidate) =>
      publicPostbackEventId(candidate, input.eventType, input.transactionReference),
    );
    const clickSelect = {
      id: true,
      clickId: true,
      trafficSourceId: true,
      trackingTokens: true,
      campaign: { select: { defaultCurrency: true, ownerId: true } },
      trafficSource: { select: { enabled: true, configuration: true } },
    } as const;
    const [existing, click] = await Promise.all([
      cidCandidates.length === 1
        ? prisma.conversion.findUnique({
          where: { source_eventId: { source: PUBLIC_POSTBACK_SOURCE, eventId: eventIdCandidates[0] } },
          select: { id: true },
        })
        : prisma.conversion.findFirst({
          where: { source: PUBLIC_POSTBACK_SOURCE, eventId: { in: eventIdCandidates } },
          select: { id: true },
        }),
      cidCandidates.length === 1
        ? prisma.click.findUnique({
          where: { clickId: cidCandidates[0] },
          select: clickSelect,
        })
        : prisma.click.findFirst({
          where: { clickId: { in: cidCandidates } },
          select: clickSelect,
        }),
    ]);
    if (existing) return pixelResponse(correlationId);
    if (!click) return pixelResponse(correlationId, 404);

    const needsPerEventLookup =
      click.trafficSource?.enabled === true
      && typeof click.trafficSource.configuration === "object"
      && click.trafficSource.configuration !== null
      && !Array.isArray(click.trafficSource.configuration)
      && (click.trafficSource.configuration as Record<string, unknown>).postbackMode === "per_event";

    const canonicalEventId = publicPostbackEventId(click.clickId, input.eventType, input.transactionReference);
    const conversion = await prisma.$transaction(async (transaction) => {
      const created = await transaction.conversion.create({
        data: {
          clickRecordId: click.id,
          source: PUBLIC_POSTBACK_SOURCE,
          eventId: canonicalEventId,
          eventType: input.eventType,
          occurredAt: input.occurredAt,
          valueMinor: input.valueMinor,
          currency: input.currency ?? click.campaign.defaultCurrency,
          transactionReference: input.transactionReference,
          payloadHash: hashConversionPayload(Object.fromEntries(url.searchParams.entries())),
          metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
          validationState: "accepted",
          correlationId,
        },
        select: { id: true },
      });

      const conversionDefinitions = needsPerEventLookup
        ? await transaction.customConversion.findMany({
          where: { ownerId: click.campaign.ownerId },
          select: { id: true, eventValues: true, sendPostbackToTrafficSource: true },
        })
        : [];
      const destination = click.trafficSource?.enabled
        ? getConversionPostbackDestination(click.trafficSource.configuration, input.eventType, conversionDefinitions)
        : undefined;
      if (!isSetupTestClick(click.trackingTokens) && click.trafficSourceId !== null && click.trafficSource?.enabled && destination !== undefined) {
        await transaction.outboundPostback.create({
          data: {
            conversionId: created.id,
            trafficSourceId: click.trafficSourceId,
            destination,
            correlationId,
          },
        });
      }
      return created;
    });

    logger.info("public_postback.accepted", {
      correlationId,
      conversionId: conversion.id,
      eventType: input.eventType,
    });
    return pixelResponse(correlationId);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return pixelResponse(correlationId);
    }
    logger.error("public_postback.failed", {
      correlationId,
      error: error instanceof Error ? error.message : "unknown",
    });
    return pixelResponse(correlationId, 500);
  }
}
