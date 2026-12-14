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

  it("reports database readiness", async () => {
    const { createApp } = await import("./app.js");
    const response = await request(createApp({ readinessCheck: async () => 1 })).get("/ready").expect(200);
    expect(response.body).toEqual({ ok: true, service: "rorex-api", database: "ready" });
  });

  it("returns unavailable when the database readiness check fails", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp({ readinessCheck: async () => Promise.reject(new Error("offline")) });
    const response = await request(app).get("/ready").expect(503);
    expect(response.body.database).toBe("unavailable");
  });

  it("allows configured browser origins and rejects others", async () => {
    const { createApp } = await import("./app.js");
    await request(createApp())
      .get("/health")
      .set("Origin", "http://localhost:3000")
      .expect("Access-Control-Allow-Origin", "http://localhost:3000")
      .expect(200);
    const rejected = await request(createApp())
      .get("/health")
      .set("Origin", "https://example.com")
      .expect(200);
    expect(rejected.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("uses cross-site-safe refresh cookies in production", async () => {
    const { refreshCookieOptions } = await import("./routes/auth.js");
    expect(refreshCookieOptions(true)).toMatchObject({
      httpOnly: true,
      sameSite: "none",
      secure: true,
      path: "/",
    });
  });

  it("requires an extension token to submit a company validation", async () => {
    const { createApp } = await import("./app.js");
    const response = await request(createApp())
      .post("/extension/company-validation")
      .send({ companyName: "Acme", isValid: true })
      .expect(401);
    expect(response.body.error).toBe("Missing extension token.");
  });

  it("requires an extension token to read company validations", async () => {
    const { createApp } = await import("./app.js");
    await request(createApp()).get("/extension/company-validation").expect(401);
  });

  it("requires an extension token to search companies", async () => {
    const { createApp } = await import("./app.js");
    await request(createApp()).get("/extension/company-search?q=acme").expect(401);
  });

  it("requires an extension token to list applied companies", async () => {
    const { createApp } = await import("./app.js");
    const response = await request(createApp()).get("/extension/jobs/applied-companies").expect(401);
    expect(response.body.error).toBe("Missing extension token.");
  });

  it("requires an extension token to filter scraped jobs", async () => {
    const { createApp } = await import("./app.js");
    const response = await request(createApp())
      .post("/extension/jobs/filter-applied")
      .send({ jobs: [{ companyName: "Acme", jobTitle: "Engineer", jobUrl: "https://jobs.acme.test/1" }] })
      .expect(401);
    expect(response.body.error).toBe("Missing extension token.");
  });

  it("requires authentication for progress board data", async () => {
    const { createApp } = await import("./app.js");
    await request(createApp()).get("/progress-board").expect(401);
    await request(createApp()).get("/progress-board/candidates?q=acme").expect(401);
  });

  it("requires authentication for application events", async () => {
    const { createApp } = await import("./app.js");
    await request(createApp()).post("/resume-events/event-1/events").send({}).expect(401);
  });

  it("requires an administrator for authorization management", async () => {
    const { createApp } = await import("./app.js");
    const response = await request(createApp()).get("/admin/users").expect(401);
    expect(response.body.error).toBe("Missing access token.");
    await request(createApp()).get("/admin/overview").expect(401);
  });

  it("requires authentication for calendar data", async () => {
    const { createApp } = await import("./app.js");
    await request(createApp())
      .get("/calendar/events?start=2026-08-01T00:00:00.000Z&end=2026-09-01T00:00:00.000Z")
      .expect(401);
  });
});
