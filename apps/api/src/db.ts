import { PrismaClient } from "@prisma/client";

// Singleton Prisma Client (aman terhadap hot-reload `bun --watch`).
const globalForPrisma = globalThis as unknown as { __vulkasPrisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.__vulkasPrisma ?? new PrismaClient({ log: ["warn", "error"] });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__vulkasPrisma = prisma;
}

export * from "@prisma/client";
