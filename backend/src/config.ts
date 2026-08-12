import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { z } from "zod";

const currentDir = path.dirname(fileURLToPath(import.meta.url));

loadEnv({ path: path.resolve(currentDir, "../../.env") });
loadEnv({ path: path.resolve(currentDir, "../.env"), override: false });

const devDefaults =
  process.env.NODE_ENV === "production"
    ? {}
    : {
        API_HOST: "0.0.0.0",
        API_PORT: "4001",
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/postgres?schema=rorex",
        JWT_ACCESS_SECRET: "local-development-access-secret-change-before-production",
        JWT_REFRESH_SECRET: "local-development-refresh-secret-change-before-production",
      };

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(4001),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  ACCESS_TOKEN_TTL: z.string().default("36500d"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(36500),
});

export const env = envSchema.parse({ ...devDefaults, ...process.env });
