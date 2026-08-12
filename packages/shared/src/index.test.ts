import { describe, expect, it } from "vitest";
import {
  calendarEventInputSchema,
  calendarRangeQuerySchema,
  createApplicationEventSchema,
  manualResumeEventSchema,
  moveProgressBoardItemSchema,
  normalizeCompanyMatchKey,
  progressBoardCandidatesQuerySchema,
  progressBoardQuerySchema,
  resumeDownloadEventSchema,
  resumeEventQuerySchema,
  updateApplicationEventSchema,
} from "./index.js";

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

describe("manualResumeEventSchema", () => {
  it("accepts an attached resume file", () => {
    const parsed = manualResumeEventSchema.parse({
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      resumeFile: {
        filename: "Acme_Senior_Engineer.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        base64: "UEsDBA==",
      },
    });

    expect(parsed.resumeFile?.filename).toBe("Acme_Senior_Engineer.docx");
  });
});

describe("normalizeCompanyMatchKey", () => {
  it("collapses case, whitespace, and punctuation to a stable key", () => {
    expect(normalizeCompanyMatchKey("Google, Inc.")).toBe("googleinc");
    expect(normalizeCompanyMatchKey("  google   inc ")).toBe("googleinc");
    expect(normalizeCompanyMatchKey("GOOGLE INC")).toBe("googleinc");
  });

  it("returns an empty key when there is no alphanumeric content", () => {
    expect(normalizeCompanyMatchKey("   ")).toBe("");
    expect(normalizeCompanyMatchKey("-- . --")).toBe("");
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

describe("progress board contracts", () => {
  it("coerces progress board pagination from query strings", () => {
    expect(progressBoardQuerySchema.parse({ stageId: "stage-1", page: "2", pageSize: "16" })).toEqual({
      stageId: "stage-1",
      q: "",
      page: 2,
      pageSize: 16,
    });
    expect(() => progressBoardQuerySchema.parse({ pageSize: "51" })).toThrow();
  });

  it("parses false query-string booleans without truthy coercion", () => {
    expect(progressBoardCandidatesQuerySchema.parse({ includeAdded: "false" }).includeAdded).toBe(false);
    expect(progressBoardCandidatesQuerySchema.parse({ includeAdded: "true" }).includeAdded).toBe(true);
  });

  it("validates card movement positions", () => {
    expect(moveProgressBoardItemSchema.parse({ stageId: "stage-1", position: 0 })).toEqual({
      stageId: "stage-1",
      position: 0,
    });
    expect(() => moveProgressBoardItemSchema.parse({ stageId: "stage-1", position: -1 })).toThrow();
  });

  it("rejects schedules whose end precedes their start", () => {
    expect(() =>
      createApplicationEventSchema.parse({
        title: "Technical interview",
        roundType: "TECHNICAL",
        startAt: "2026-08-08T15:00:00.000Z",
        endAt: "2026-08-08T14:00:00.000Z",
      }),
    ).toThrow();
  });

  it("requires at least one field when updating a schedule", () => {
    expect(() => updateApplicationEventSchema.parse({})).toThrow();
    expect(updateApplicationEventSchema.parse({ notes: null })).toEqual({ notes: null });
  });

  it("accepts full local calendar event fields", () => {
    const event = createApplicationEventSchema.parse({
      title: "Hiring manager interview",
      roundType: "TECHNICAL",
      startAt: "2026-08-08T15:00:00.000Z",
      endAt: "2026-08-08T16:00:00.000Z",
      isAllDay: false,
      timeZone: "America/New_York",
      location: "Microsoft Teams",
    });
    expect(event.location).toBe("Microsoft Teams");
    expect(event.timeZone).toBe("America/New_York");
  });

  it("validates calendar ranges and event times", () => {
    expect(calendarRangeQuerySchema.parse({
      start: "2026-08-01T00:00:00.000Z",
      end: "2026-09-01T00:00:00.000Z",
    }).start).toContain("2026-08");
    expect(() => calendarRangeQuerySchema.parse({
      start: "2026-09-01T00:00:00.000Z",
      end: "2026-08-01T00:00:00.000Z",
    })).toThrow();
    expect(() => calendarEventInputSchema.parse({
      title: "Invalid",
      roundType: "OTHER",
      applicationId: "application-1",
      startAt: "2026-08-08T16:00:00.000Z",
      endAt: "2026-08-08T15:00:00.000Z",
    })).toThrow();
  });
});
