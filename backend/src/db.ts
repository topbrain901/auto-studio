import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { env } from "./config.js";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const databaseUrl = new URL(env.DATABASE_URL);
const schema = databaseUrl.searchParams.get("schema") ?? "public";

export function databaseSchema() {
  return schema;
}
databaseUrl.searchParams.delete("schema");
const adapter = new PrismaPg(
  { connectionString: databaseUrl.toString(), connectionTimeoutMillis: 8_000 },
  { schema },
);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    transactionOptions: {
      maxWait: 5_000,
      timeout: 60_000,
    },
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
