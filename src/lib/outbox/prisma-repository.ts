import type { PrismaClient } from "@/generated/prisma/client";
import { OutboundPostbackStatus } from "@/generated/prisma/enums";

import type { OutboxJob, OutboxRepository } from "@/lib/outbox/worker";

const STALE_LEASE_MS = 5 * 60_000;

/**
 * Prisma-backed queue operations. Due rows (and expired processing leases) are
 * claimed in a single atomic UPDATE ... FOR UPDATE SKIP LOCKED statement.
 */
export function createPrismaOutboxRepository(client: PrismaClient): OutboxRepository {
  return {
    async claimDue(limit, workerId, now): Promise<OutboxJob[]> {
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      const staleBefore = new Date(now.getTime() - STALE_LEASE_MS);

      const claimedRows = await client.$queryRaw<{ id: string }[]>`
        UPDATE outbound_postbacks
        SET status = 'processing'::outbound_postback_status,
            locked_at = ${now},
            locked_by = ${workerId},
            updated_at = ${now}
        WHERE id IN (
          SELECT id
          FROM outbound_postbacks
          WHERE (
            status IN ('pending'::outbound_postback_status, 'retryable_failed'::outbound_postback_status)
            AND next_attempt_at <= ${now}
          )
          OR (
            status = 'processing'::outbound_postback_status
            AND locked_at < ${staleBefore}
          )
          ORDER BY next_attempt_at ASC, created_at ASC
          LIMIT ${safeLimit}
          FOR UPDATE SKIP LOCKED
        )
        RETURNING id
      `;

      if (claimedRows.length === 0) {
        return [];
      }

      const claimedIds = claimedRows.map((row) => row.id);
      const rows = await client.outboundPostback.findMany({
        where: { id: { in: claimedIds } },
        select: {
          id: true,
          attemptCount: true,
          destination: true,
          requestFingerprint: true,
          correlationId: true,
          status: true,
          nextAttemptAt: true,
          conversion: {
            select: {
              eventId: true,
              eventType: true,
              valueMinor: true,
              currency: true,
              occurredAt: true,
              transactionReference: true,
              metadata: true,
              click: {
                select: {
                  clickId: true,
                  trackingTokens: true,
                  ipAddress: true,
                  userAgent: true,
                  clickedAt: true,
                  destinationUrl: true,
                },
              },
            },
          },
          trafficSource: { select: { type: true, configuration: true, enabled: true } },
        },
      });

      const rowsById = new Map(rows.map((row) => [row.id, row]));
      const claimed: OutboxJob[] = [];
      for (const id of claimedIds) {
        const candidate = rowsById.get(id);
        if (!candidate) {
          continue;
        }
        claimed.push({
          id: candidate.id,
          attemptCount: candidate.attemptCount,
          destination: candidate.destination,
          requestFingerprint: candidate.requestFingerprint,
          correlationId: candidate.correlationId,
          providerId: candidate.trafficSource.enabled ? candidate.trafficSource.type : undefined,
          providerConfiguration: candidate.trafficSource.enabled ? candidate.trafficSource.configuration : undefined,
          clickTokens: candidate.conversion.click.trackingTokens as Record<string, unknown>,
          clickContext: {
            ipAddress: candidate.conversion.click.ipAddress,
            userAgent: candidate.conversion.click.userAgent,
            clickedAt: candidate.conversion.click.clickedAt,
            destinationUrl: candidate.conversion.click.destinationUrl,
          },
          conversion: {
            eventId: candidate.conversion.eventId,
            eventType: candidate.conversion.eventType,
            valueMinor: candidate.conversion.valueMinor,
            currency: candidate.conversion.currency,
            occurredAt: candidate.conversion.occurredAt,
            clickId: candidate.conversion.click.clickId,
            transactionReference: candidate.conversion.transactionReference,
            metadata:
              candidate.conversion.metadata &&
              typeof candidate.conversion.metadata === "object" &&
              !Array.isArray(candidate.conversion.metadata)
                ? (candidate.conversion.metadata as Record<string, unknown>)
                : undefined,
          },
        });
      }
      return claimed;
    },

    async markDelivered(jobId, details) {
      await client.outboundPostback.updateMany({
        where: { id: jobId, status: OutboundPostbackStatus.processing },
        data: {
          status: OutboundPostbackStatus.delivered,
          deliveredAt: details.now,
          lastResponseStatus: details.responseStatus,
          lastResponseSummary: details.responseSummary,
          lockedAt: null,
          lockedBy: null,
          updatedAt: details.now,
        },
      });
    },

    async markRetryableFailed(jobId, details) {
      await client.outboundPostback.updateMany({
        where: { id: jobId, status: OutboundPostbackStatus.processing },
        data: {
          status: OutboundPostbackStatus.retryable_failed,
          attemptCount: details.attemptCount,
          nextAttemptAt: details.nextAttemptAt,
          lastResponseStatus: details.responseStatus,
          lastError: details.error,
          lockedAt: null,
          lockedBy: null,
          updatedAt: details.now,
        },
      });
    },

    async markPermanentlyFailed(jobId, details) {
      await client.outboundPostback.updateMany({
        where: { id: jobId, status: OutboundPostbackStatus.processing },
        data: {
          status: OutboundPostbackStatus.permanently_failed,
          attemptCount: details.attemptCount,
          lastResponseStatus: details.responseStatus,
          lastError: details.error,
          lockedAt: null,
          lockedBy: null,
          updatedAt: details.now,
        },
      });
    },
  };
}

