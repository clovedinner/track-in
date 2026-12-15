import { describe, expect, it } from "vitest";

import { getRetryDelayMs, processDueOutbox, type OutboxJob, type OutboxRepository } from "./worker";

function repositoryFor(jobs: OutboxJob[]) {
  const updates: Record<string, unknown>[] = [];
  const repository: OutboxRepository = {
    async claimDue() {
      return jobs;
    },
    async markDelivered(jobId, details) {
      updates.push({ status: "delivered", jobId, ...details });
    },
    async markRetryableFailed(jobId, details) {
      updates.push({ status: "retryable_failed", jobId, ...details });
    },
    async markPermanentlyFailed(jobId, details) {
      updates.push({ status: "permanently_failed", jobId, ...details });
    },
  };
  return { repository, updates };
}

const job = (overrides: Partial<OutboxJob> = {}): OutboxJob => ({
  id: "job-1",
  attemptCount: 0,
  destination: "https://ads.example.test/postback",
  requestFingerprint: null,
  correlationId: "correlation-1",
  ...overrides,
});

describe("outbox worker", () => {
  it("marks a successful delivery as delivered", async () => {
    const { repository, updates } = repositoryFor([job()]);
    const result = await processDueOutbox(repository, async () => ({
      outcome: "delivered",
      responseStatus: 200,
      responseSummary: "accepted",
    }), "worker-1");

    expect(result).toEqual({ claimed: 1, delivered: 1, retrying: 0, permanentlyFailed: 0 });
    expect(updates[0]).toMatchObject({ status: "delivered", responseStatus: 200 });
  });

  it("schedules transient failures with bounded jittered backoff", async () => {
    const now = new Date("2026-10-04T00:00:00.000Z");
    const { repository, updates } = repositoryFor([job({ attemptCount: 1 })]);
    await processDueOutbox(repository, async () => ({ outcome: "failed", kind: "transient", error: "timeout" }), "worker-1", {
      now: () => now,
      baseDelayMs: 1_000,
      maxDelayMs: 5_000,
      random: () => 0,
    });

    expect(updates[0]).toMatchObject({ status: "retryable_failed", attemptCount: 2, error: "timeout" });
    expect((updates[0] as { nextAttemptAt: Date }).nextAttemptAt).toEqual(new Date("2026-10-04T00:00:01.000Z"));
  });

  it("does not retry permanent failures or exhausted transient failures", async () => {
    const { repository, updates } = repositoryFor([job({ id: "permanent" }), job({ id: "exhausted", attemptCount: 2 })]);
    const result = await processDueOutbox(repository, async (currentJob) =>
      currentJob.id === "permanent"
        ? { outcome: "failed", kind: "permanent", responseStatus: 400, error: "invalid token" }
        : { outcome: "failed", kind: "transient", responseStatus: 503, error: "unavailable" },
      "worker-1",
      { maxAttempts: 3 },
    );

    expect(result.permanentlyFailed).toBe(2);
    expect(updates).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: "permanently_failed", jobId: "permanent", attemptCount: 1 }),
      expect.objectContaining({ status: "permanently_failed", jobId: "exhausted", attemptCount: 3 }),
    ]));
  });

  it("caps retry delay", () => {
    expect(getRetryDelayMs(20, { baseDelayMs: 1_000, maxDelayMs: 5_000, random: () => 1 })).toBe(5_000);
  });

  it("delivers jobs concurrently up to the configured concurrency bound without stalling behind a slow job", async () => {
    const jobs = Array.from({ length: 6 }, (_, index) => job({ id: `job-${index + 1}` }));
    const { repository, updates } = repositoryFor(jobs);
    const pending = new Map<string, () => void>();
    const started: string[] = [];
    const completed: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;

    const flush = async () => {
      await new Promise((resolve) => setImmediate(resolve));
    };

    const runPromise = processDueOutbox(
      repository,
      async (currentJob) => {
        started.push(currentJob.id);
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
          await new Promise<void>((resolve) => {
            pending.set(currentJob.id, resolve);
          });
          completed.push(currentJob.id);
          return { outcome: "delivered", responseStatus: 200 };
        } finally {
          inFlight -= 1;
        }
      },
      "worker-1",
      { concurrency: 3 },
    );

    await flush();
    expect(started).toEqual(["job-1", "job-2", "job-3"]);
    expect(inFlight).toBe(3);

    // Keep job-1 slow while completing faster sibling jobs.
    pending.get("job-2")?.();
    pending.get("job-3")?.();
    await flush();
    expect(started).toEqual(["job-1", "job-2", "job-3", "job-4", "job-5"]);
    expect(inFlight).toBe(3);

    pending.get("job-4")?.();
    pending.get("job-5")?.();
    await flush();
    expect(started).toEqual(["job-1", "job-2", "job-3", "job-4", "job-5", "job-6"]);
    expect(inFlight).toBe(2);

    pending.get("job-6")?.();
    await flush();
    expect(completed).toEqual(["job-2", "job-3", "job-4", "job-5", "job-6"]);
    expect(inFlight).toBe(1);

    pending.get("job-1")?.();
    const result = await runPromise;

    expect(maxInFlight).toBe(3);
    expect(result).toEqual({ claimed: 6, delivered: 6, retrying: 0, permanentlyFailed: 0 });
    expect(updates).toHaveLength(6);
  });

  it("clamps concurrency below 1 to serial execution", async () => {
    const jobs = [job({ id: "job-1" }), job({ id: "job-2" }), job({ id: "job-3" })];
    const { repository } = repositoryFor(jobs);
    let inFlight = 0;
    let maxInFlight = 0;

    const result = await processDueOutbox(
      repository,
      async () => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setImmediate(resolve));
        inFlight -= 1;
        return { outcome: "delivered", responseStatus: 200 };
      },
      "worker-1",
      { concurrency: 0 },
    );

    expect(maxInFlight).toBe(1);
    expect(result).toEqual({ claimed: 3, delivered: 3, retrying: 0, permanentlyFailed: 0 });
  });

  it("isolates thrown deliver errors as transient failures without aborting sibling jobs", async () => {
    const now = new Date("2026-10-04T00:00:00.000Z");
    const jobs = [job({ id: "throws-error" }), job({ id: "ok-1" }), job({ id: "ok-2" })];
    const { repository, updates } = repositoryFor(jobs);

    const result = await processDueOutbox(
      repository,
      async (currentJob) => {
        await new Promise((resolve) => setImmediate(resolve));
        if (currentJob.id === "throws-error") {
          throw new Error("socket hang up");
        }
        return { outcome: "delivered", responseStatus: 204 };
      },
      "worker-1",
      { concurrency: 3, now: () => now, baseDelayMs: 1_000, maxDelayMs: 5_000, random: () => 0 },
    );

    expect(result).toEqual({ claimed: 3, delivered: 2, retrying: 1, permanentlyFailed: 0 });
    expect(updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: "retryable_failed",
          jobId: "throws-error",
          attemptCount: 1,
          error: "socket hang up",
        }),
        expect.objectContaining({ status: "delivered", jobId: "ok-1", responseStatus: 204 }),
        expect.objectContaining({ status: "delivered", jobId: "ok-2", responseStatus: 204 }),
      ]),
    );
  });
});

