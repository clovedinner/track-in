import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";

import { PrismaClient } from "@/generated/prisma/client";
import { logger } from "@/lib/observability/logger";

function isNeonHost(connectionString: string): boolean {
  try {
    return new URL(connectionString).hostname.toLowerCase().endsWith(".neon.tech");
  } catch {
    return false;
  }
}

function configureNeonTransport(connectionString: string | undefined) {
  // Use stateless HTTPS fetch for non-transactional pool queries on Neon hosts
  // to avoid Node WebSocket ErrorEvent drops/handshake spikes, while keeping
  // WebSocket connections available for interactive $transaction calls.
  if (connectionString && isNeonHost(connectionString)) {
    neonConfig.poolQueryViaFetch = true;
  }
}

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is required to create the Prisma client.");
  }

  configureNeonTransport(connectionString);

  return new PrismaClient({
    adapter: new PrismaNeon(
      { connectionString },
      {
        onPoolError: (error) => {
          logger.error("database.pool_error", {
            errorName: error instanceof Error ? error.name : "UnknownError",
            errorMessage: error instanceof Error ? error.message : String(error),
          });
        },
        onConnectionError: (error) => {
          logger.error("database.connection_error", {
            errorName: error instanceof Error ? error.name : "UnknownError",
            errorMessage: error instanceof Error ? error.message : String(error),
          });
        },
      },
    ),
  });
}

configureNeonTransport(process.env.DATABASE_URL);

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
