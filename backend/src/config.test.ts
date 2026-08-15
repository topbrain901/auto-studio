import { describe, expect, it } from "vitest";
import { parseEnv } from "./config.js";

const productionEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:password@runtime-pooler.neon.tech/rorex?sslmode=require",
  DIRECT_URL: "postgresql://user:password@runtime.neon.tech/rorex?sslmode=require",
  JWT_ACCESS_SECRET: "production-access-secret",
  JWT_REFRESH_SECRET: "production-refresh-secret",
};

describe("environment configuration", () => {
  it("prefers Render's PORT over API_PORT", () => {
    const parsed = parseEnv({ ...productionEnv, PORT: "10000", API_PORT: "4001" });
    expect(parsed.API_PORT).toBe(10000);
  });

  it("rejects production database URLs without required TLS", () => {
    expect(() => parseEnv({
      ...productionEnv,
      DATABASE_URL: "postgresql://user:password@runtime-pooler.neon.tech/rorex",
    })).toThrow(/sslmode=require/);
  });

  it("rejects channel binding that Prisma cannot negotiate", () => {
    expect(() => parseEnv({
      ...productionEnv,
      DATABASE_URL: `${productionEnv.DATABASE_URL}&channel_binding=require`,
    })).toThrow(/must not require channel binding/);
  });
});
