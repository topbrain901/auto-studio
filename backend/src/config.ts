import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { z } from "zod";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

loadEnv({ path: path.resolve(currentDir, "../../.env") });
loadEnv({ path: path.resolve(currentDir, "../.env"), override: false });

const postgresUrl = z.string().url().refine(
  (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
  "Must be a PostgreSQL connection URL.",
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  DATABASE_URL: postgresUrl,
  DIRECT_URL: postgresUrl.optional(),
  CORS_ORIGINS: z.string().default("http://localhost:3000").transform((value, context) => {
    const origins = value.split(",").map((origin) => origin.trim()).filter(Boolean);
    for (const origin of origins) {
      try {
        const parsed = new URL(origin);
        if (!["http:", "https:", "chrome-extension:", "moz-extension:"].includes(parsed.protocol)) {
          context.addIssue({ code: "custom", message: `Unsupported CORS origin: ${origin}` });
        }
      } catch {
        context.addIssue({ code: "custom", message: `Invalid CORS origin: ${origin}` });
      }
    }
    return origins;
  }),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
}).superRefine((value, context) => {
  if (value.NODE_ENV !== "production") return;

  for (const key of ["DIRECT_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"] as const) {
    if (!value[key]) {
      context.addIssue({ code: "custom", path: [key], message: `${key} is required in production.` });
    }
  }

  for (const key of ["DATABASE_URL", "DIRECT_URL"] as const) {
    const url = value[key];
    if (url && new URL(url).searchParams.get("sslmode") !== "require") {
      context.addIssue({ code: "custom", path: [key], message: `${key} must use sslmode=require in production.` });
    }
  }

  if (value.CORS_ORIGINS.length === 0) {
    context.addIssue({ code: "custom", path: ["CORS_ORIGINS"], message: "At least one CORS origin is required." });
  }
});

export function parseEnv(source: NodeJS.ProcessEnv) {
  const isProduction = source.NODE_ENV === "production";
  const devDefaults: Record<string, string> = isProduction
    ? {}
    : {
        API_HOST: "0.0.0.0",
        API_PORT: "4001",
        DATABASE_URL: "postgresql://rorex:rorex@localhost:5432/rorex?schema=public",
        DIRECT_URL: "postgresql://rorex:rorex@localhost:5432/rorex?schema=public",
        JWT_ACCESS_SECRET: "local-development-access-secret-change-before-production",
        JWT_REFRESH_SECRET: "local-development-refresh-secret-change-before-production",
      };

  return envSchema.parse({
    ...devDefaults,
    ...source,
    API_PORT: source.PORT ?? source.API_PORT ?? devDefaults.API_PORT,
  });
}

export const env = parseEnv(process.env);
