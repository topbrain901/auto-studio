import { describe, expect, it } from "vitest";
import {
  APPLIED_APPLICATION_STATUSES,
  APPLICATION_STATUSES,
  APPLICATION_STATUS_RANK,
  applicationStatusSchema,
  calendarEventInputSchema,
  calendarRangeQuerySchema,
  createApplicationEventSchema,
  filterAppliedJobsSchema,
  formatInterviewPack,
  isAppliedStatus,
  manualResumeEventSchema,
  normalizeCompanyIdentityKey,
  moveProgressBoardItemSchema,
  normalizeCompanyMatchKey,
  progressBoardCandidatesQuerySchema,
  progressBoardQuerySchema,
  resumeDownloadEventSchema,
  resumeEventQuerySchema,
  updateApplicationEventSchema,
} from "./index.js";

describe("interview copy pack", () => {
  it("wraps the job description and resume, then appends the saved prompt", () => {
    expect(formatInterviewPack("Build APIs", "Jane Doe\nEngineer", "Ask about system design.")).toBe(
      [
        "This is JD:",
        "```",
        "Build APIs",
        "```",
        "This is Resume:",
        "```",
        "Jane Doe",
        "Engineer",
        "```",
        "Ask about system design.",
        "",
      ].join("\n"),
    );
  });
});

describe("application statuses", () => {
  it("orders TAILORED before APPLIED and centralizes applied semantics", () => {
    expect(APPLICATION_STATUSES.slice(0, 3)).toEqual(["TAILORED", "APPLIED", "SCREENING"]);
    expect(applicationStatusSchema.parse("TAILORED")).toBe("TAILORED");
    expect(APPLICATION_STATUS_RANK.TAILORED).toBeLessThan(APPLICATION_STATUS_RANK.APPLIED);
    expect(isAppliedStatus("TAILORED")).toBe(false);
    expect(isAppliedStatus("APPLIED")).toBe(true);
    expect(isAppliedStatus("WITHDRAWN")).toBe(true);
    expect(APPLIED_APPLICATION_STATUSES).not.toContain("TAILORED");
  });

  it("keeps manual resume history creation defaulted to APPLIED", () => {
    const parsed = manualResumeEventSchema.parse({
      companyName: "Acme",
      jobTitle: "Engineer",
    });
    expect(parsed.status).toBe("APPLIED");
  });
});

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

  it("accepts Jerry tailored-resume events", () => {
    const parsed = resumeDownloadEventSchema.parse({
      resumeFilename: "Jared Michael Blatt_Acme_Senior Engineer.docx",
      idempotencyKey: "tailor:jerry-abc123",
      sourceEvent: "jerry_tailored_resume",
    });

    expect(parsed.sourceEvent).toBe("jerry_tailored_resume");
  });

  it("accepts CGG Autobid submissions", () => {
    const parsed = resumeDownloadEventSchema.parse({
      resumeFilename: "Steven_Atkins_Resume.pdf",
      idempotencyKey: "cgg:abc123",
      sourceEvent: "cgg_autobid_submitted",
    });

    expect(parsed.sourceEvent).toBe("cgg_autobid_submitted");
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

describe("filterAppliedJobsSchema", () => {
  it("accepts a Jobright batch and applies optional field defaults", () => {
    const parsed = filterAppliedJobsSchema.parse({
      jobs: [{ companyName: "Acme", jobTitle: "Engineer", jobUrl: "https://jobs.acme.test/1" }],
    });

    expect(parsed.jobs[0]).toEqual({
      companyName: "Acme",
      jobTitle: "Engineer",
      jobUrl: "https://jobs.acme.test/1",
      jobDescription: "",
      postedTime: "",
      postedAgeHours: null,
      jobrightId: "",
    });
  });

  it("rejects invalid URLs and empty batches", () => {
    expect(() => filterAppliedJobsSchema.parse({ jobs: [] })).toThrow();
    expect(() => filterAppliedJobsSchema.parse({ jobs: [{ jobUrl: "not-a-url" }] })).toThrow();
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

describe("normalizeCompanyIdentityKey", () => {
  it("treats common legal suffix variants as the same company", () => {
    expect(normalizeCompanyIdentityKey("The Acme, Inc.")).toBe("acme");
    expect(normalizeCompanyIdentityKey("Acme LLC")).toBe("acme");
    expect(normalizeCompanyIdentityKey("Acme Company Limited")).toBe("acme");
  });

  it("does not collapse different companies with similar names", () => {
    expect(normalizeCompanyIdentityKey("Meta")).not.toBe(normalizeCompanyIdentityKey("Metabase"));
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

  it("parses a false phone filter without truthy string coercion", () => {
    expect(resumeEventQuerySchema.parse({ hasPhone: "false" }).hasPhone).toBe(false);
  });

  it("accepts an exact CGG source filter", () => {
    expect(resumeEventQuerySchema.parse({ sourceEvent: "cgg_autobid_submitted" }).sourceEvent)
      .toBe("cgg_autobid_submitted");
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
