import { NextResponse } from "next/server";

import {
  parseDeliveryHealthLimit,
  parseDeliveryHealthStatus,
} from "@/lib/admin/delivery-health";
import { getDeliveryHealthWorkspace } from "@/lib/admin/delivery-health-data";
import { ApiError, apiErrorResponse } from "@/lib/http/api-error";
import { getCorrelationId } from "@/lib/observability/correlation-id";
import { logger } from "@/lib/observability/logger";
import { requireCurrentUser } from "@/lib/auth/current-user";

export async function GET(request: Request): Promise<NextResponse> {
  const correlationId = getCorrelationId(request);
  const url = new URL(request.url);
  const requestedStatus = url.searchParams.get("status");
  const status = parseDeliveryHealthStatus(requestedStatus);

  if (requestedStatus !== null && status === undefined) {
    return apiErrorResponse(new ApiError("invalid_request", 400, "Invalid delivery status."), correlationId);
  }

  let limit: number;
  const cursor = url.searchParams.get("cursor") ?? undefined;
  if (cursor && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cursor)) {
    return apiErrorResponse(new ApiError("invalid_request", 400, "Invalid cursor."), correlationId);
  }
  let user: Awaited<ReturnType<typeof requireCurrentUser>>;
  try {
    user = await requireCurrentUser();
    limit = parseDeliveryHealthLimit(url.searchParams.get("limit"));
  } catch (error) {
    return apiErrorResponse(new ApiError(error instanceof Error && error.message === "Authentication required." ? "unauthorized" : "invalid_request", error instanceof Error && error.message === "Authentication required." ? 401 : 400, error instanceof Error ? error.message : "Invalid limit."), correlationId);
  }

  try {
    const workspace = await getDeliveryHealthWorkspace(user.id, { status, limit, cursor });
    return NextResponse.json(workspace, { headers: { "x-request-id": correlationId } });
  } catch (error) {
    logger.error("admin.delivery_health_list_failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      requestId: correlationId,
    });
    return apiErrorResponse(new ApiError("internal_error", 500, "Unable to load delivery health."), correlationId);
  }
}
