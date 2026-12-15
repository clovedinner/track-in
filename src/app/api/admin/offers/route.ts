import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { getCorrelationId } from "@/lib/observability/correlation-id";
import { logger } from "@/lib/observability/logger";
import { ApiError, apiErrorResponse } from "@/lib/http/api-error";
import { OfferInputError, parseOfferInput } from "@/lib/admin/offers";
import { getOffersWorkspace } from "@/lib/admin/offers-data";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { resolveDateRange } from "@/lib/date-range";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  let user;
  try { user = await requireCurrentUser(); } catch { return apiErrorResponse(new ApiError("unauthorized", 401, "Authentication required."), correlationId); }
  try {
    const url = new URL(request.url);
    const dateRange = resolveDateRange(
      {
        range: url.searchParams.get("range"),
        from: url.searchParams.get("from"),
        to: url.searchParams.get("to"),
      },
      user.timezone,
      { defaultPreset: "all" },
    );
    const { offers, customConversions } = await getOffersWorkspace(user.id, {
      from: dateRange.from,
      to: dateRange.to,
    });
    return NextResponse.json({ offers, customConversions }, { headers: { "x-request-id": correlationId } });
  } catch (error) {
    logger.error("admin.offer_list_failed", { requestId: correlationId, errorType: error instanceof Error ? error.name : "Unknown" });
    return apiErrorResponse(new ApiError("internal_error", 500, "Unable to list offers."), correlationId);
  }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  let user;
  try { user = await requireCurrentUser(); } catch { return apiErrorResponse(new ApiError("unauthorized", 401, "Authentication required."), correlationId); }
  let body: unknown;
  try { body = await request.json(); } catch { return apiErrorResponse(new ApiError("invalid_request", 400, "Request body must be valid JSON."), correlationId); }
  try {
    const input = parseOfferInput(body);
    const offer = await prisma.offer.create({ data: { ...input, ownerId: user.id }, select: { id: true, name: true, offerUrl: true, createdAt: true } });
    return NextResponse.json({ offer }, { status: 201, headers: { "x-request-id": correlationId } });
  } catch (error) {
    if (error instanceof OfferInputError) return apiErrorResponse(new ApiError("invalid_request", 400, `${error.field}: ${error.message}`), correlationId);
    return apiErrorResponse(new ApiError("internal_error", 500, "Unable to create offer."), correlationId);
  }
}
