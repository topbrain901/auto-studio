import { describe, expect, it } from "vitest";
import { resumeDownloadEventSchema, resumeEventQuerySchema } from "./index.js";

describe("resumeDownloadEventSchema", () => {
  it("accepts extension metadata and applies defaults", () => {
    const parsed = resumeDownloadEventSchema.parse({
      resumeFilename: "Jared Michael Blatt_Acme_Senior Engineer.docx",
      idempotencyKey: "tailor:abc123",
      companyName: "Acme",
      jobTitle: "Senior Engineer",
    });

    expect(parsed.sourceEvent).toBe("tailored_resume_downloaded");
    expect(parsed.keywords).toEqual([]);
    expect(parsed.fromCache).toBe(false);
  });

  it("accepts an optional resume file payload", () => {
    const parsed = resumeDownloadEventSchema.parse({
      resumeFilename: "Jared Michael Blatt_Acme_Senior Engineer.docx",
      idempotencyKey: "tailor:abc123",
      resumeFile: {
        filename: "Jared Michael Blatt_Acme_Senior Engineer.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        base64: "UEsDBA==",
      },
    });

    expect(parsed.resumeFile?.filename).toContain("Acme");
  });

  it("requires a filename and idempotency key", () => {
    expect(() => resumeDownloadEventSchema.parse({})).toThrow();
  });
});

describe("resumeEventQuerySchema", () => {
  it("coerces pagination and phone filters from query strings", () => {
    const parsed = resumeEventQuerySchema.parse({
      page: "2",
      pageSize: "50",
      hasPhone: "true",
      sort: "company",
    });

    expect(parsed.page).toBe(2);
    expect(parsed.pageSize).toBe(50);
    expect(parsed.hasPhone).toBe(true);
    expect(parsed.sort).toBe("company");
  });
});
