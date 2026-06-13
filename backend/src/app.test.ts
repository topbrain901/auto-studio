import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";

describe("Rorex API app", () => {
  beforeAll(() => {
    process.env.DATABASE_URL ||= "postgresql://rorex:rorex@localhost:5432/rorex?schema=public";
    process.env.JWT_ACCESS_SECRET ||= "test-access-secret-with-length";
    process.env.JWT_REFRESH_SECRET ||= "test-refresh-secret-with-length";
  });

  it("returns health status", async () => {
    const { createApp } = await import("./app.js");
    const response = await request(createApp()).get("/health").expect(200);
    expect(response.body).toEqual({ ok: true, service: "rorex-api" });
  });
});
