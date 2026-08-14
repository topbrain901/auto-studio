import { describe, expect, it } from "vitest";
import { parseEnv } from "./config.js";

const productionEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:password@runtime-pooler.neon.tech/rorex?sslmode=require",
  DIRECT_URL: "postgresql://user:password@runtime.neon.tech/rorex?sslmode=require",
  CORS_ORIGINS: "https://rorex.vercel.app",
  JWT_ACCESS_SECRET: "production-access-secret",
  JWT_REFRESH_SECRET: "production-refresh-secret",
};

describe("environment configuration", () => {
  it("prefers Render's PORT over API_PORT", () => {
    const parsed = parseEnv({ ...productionEnv, PORT: "10000", API_PORT: "4001" });
    expect(parsed.API_PORT).toBe(10000);
  });

  it("parses a comma-separated CORS allowlist", () => {
    const parsed = parseEnv({
      ...productionEnv,
      CORS_ORIGINS: "https://rorex.vercel.app,chrome-extension://abcdefghijklmnop",
    });
    expect(parsed.CORS_ORIGINS).toEqual([
      "https://rorex.vercel.app",
      "chrome-extension://abcdefghijklmnop",
    ]);
  });

  it("rejects production database URLs without required TLS", () => {
    expect(() => parseEnv({
      ...productionEnv,
      DATABASE_URL: "postgresql://user:password@runtime-pooler.neon.tech/rorex",
    })).toThrow(/sslmode=require/);
  });
});
