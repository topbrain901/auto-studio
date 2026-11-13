import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tailoredResumeEvent = {
    create: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    upsert: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    findMany: vi.fn(),
  };
  const user = {
    findMany: vi.fn(),
  };
  const transaction = vi.fn();
  const queryRaw = vi.fn();
  const syncBoardItemToApplicationStatus = vi.fn();
  return {
    prisma: {
      tailoredResumeEvent,
      user,
      $transaction: transaction,
      $queryRaw: queryRaw,
    },
    queryRaw,
    syncBoardItemToApplicationStatus,
    tailoredResumeEvent,
    transaction,
  };
});

vi.mock("../db.js", () => ({ prisma: mocks.prisma }));
vi.mock("../auth/middleware.js", () => {
  const authenticate = (req: Request, _res: Response, next: NextFunction) => {
    req.user = { id: "user-1", email: "user@example.test", role: "user" };
    next();
  };
  return {
    requireAuth: authenticate,
    requireExtensionAuth: authenticate,
  };
});
vi.mock("../utils/progressBoard.js", () => ({
  moveBoardItemToStage: vi.fn(),
  statusForRoundType: vi.fn(() => null),
  syncBoardItemToApplicationStatus: mocks.syncBoardItemToApplicationStatus,
}));

import { resumeEventsRouter } from "./resumeEvents.js";

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use(resumeEventsRouter);
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unexpected error" });
  });
  return app;
}

function resumeEvent(status: "TAILORED" | "APPLIED" | "SCREENING", appliedAt: Date | null = null) {
  const timestamp = new Date("2026-09-15T20:00:00.000Z");
  return {
    id: "event-1",
    jobUrl: "https://jobs.acme.test/engineer",
    jobDescription: "Build things",
    companyName: "Acme",
    jobTitle: "Engineer",
    recruiterPhone: "",
    recruiterName: null,
    recruiterEmail: null,
    status,
    appliedAt,
    statusUpdatedAt: timestamp,
    notes: null,
    resumeFilename: "Acme_Engineer_Jared Michael Blatt.docx",
    downloadId: null,
    sourceEvent: "tailored_resume_downloaded",
    extractedCompanyName: "Acme",
    extractedJobTitle: "Engineer",
    keywords: [],
    fromCache: false,
    skippedDownload: false,
    resumeFileSize: null,
    resumeMimeType: null,
    resumeStoredAt: null,
    screenshotSize: null,
    screenshotMime: null,
    resumeScreenshotSize: null,
    resumeScreenshotMime: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    applicationEvents: [],
  };
}

const downloadPayload = {
  jobUrl: "https://jobs.acme.test/engineer",
  companyName: "Acme",
  jobTitle: "Engineer",
  resumeFilename: "Acme_Engineer.docx",
  idempotencyKey: "tailor:event-1",
  skipCompanyDuplicateCheck: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
    callback({ tailoredResumeEvent: mocks.tailoredResumeEvent }));
});

describe("extension resume status lifecycle", () => {
  it("creates a download as TAILORED and ignores an appliedAt input", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue(null);
    mocks.tailoredResumeEvent.findUnique.mockResolvedValue(null);
    mocks.tailoredResumeEvent.upsert.mockResolvedValue(resumeEvent("TAILORED"));

    await request(createTestApp())
      .post("/extension/resume-download")
      .send({
        ...downloadPayload,
        sourceEvent: "jerry_tailored_resume",
        appliedAt: "2026-09-15T19:00:00.000Z",
      })
      .expect(201);

    const operation = mocks.tailoredResumeEvent.upsert.mock.calls[0]![0];
    expect(operation.create).toMatchObject({
      sourceEvent: "jerry_tailored_resume",
      status: "TAILORED",
      appliedAt: null,
      resumeFilename: "Acme_Engineer_Jared Michael Blatt.docx",
    });
    expect(operation.create.statusUpdatedAt).toBeInstanceOf(Date);
    expect(operation.update).not.toHaveProperty("status");
    expect(operation.update).not.toHaveProperty("appliedAt");
  }, 15_000);

  it("stores a CGG resume idempotently and transitions it to APPLIED", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue(null);
    mocks.tailoredResumeEvent.findUnique.mockResolvedValue(null);
    mocks.tailoredResumeEvent.upsert.mockResolvedValue({
      ...resumeEvent("TAILORED"),
      sourceEvent: "cgg_autobid_submitted",
      resumeFilename: "Acme_Engineer_Jared Michael Blatt.pdf",
      resumeFileSize: 12,
      resumeMimeType: "application/pdf",
    });

    await request(createTestApp())
      .post("/extension/resume-download")
      .send({
        ...downloadPayload,
        idempotencyKey: "cgg:application-1",
        sourceEvent: "cgg_autobid_submitted",
        resumeFilename: "Steven_Atkins_Resume.pdf",
        resumeFile: {
          filename: "Steven_Atkins_Resume.pdf",
          mimeType: "application/pdf",
          base64: "JVBERi0xLjc=",
        },
        resumeJson: { name: "Steven Atkins" },
      })
      .expect(201);

    const operation = mocks.tailoredResumeEvent.upsert.mock.calls[0]![0];
    expect(operation.create).toMatchObject({
      idempotencyKey: "cgg:application-1",
      sourceEvent: "cgg_autobid_submitted",
      status: "TAILORED",
      resumeMimeType: "application/pdf",
      resumeJson: { name: "Steven Atkins" },
    });

    mocks.tailoredResumeEvent.findUnique
      .mockReset()
      .mockResolvedValueOnce({ id: "event-1", status: "TAILORED" })
      .mockResolvedValueOnce({ id: "event-1", status: "APPLIED" });
    mocks.tailoredResumeEvent.updateMany.mockResolvedValue({ count: 1 });

    const applied = await request(createTestApp())
      .post("/extension/application-submitted")
      .send({
        idempotencyKey: "cgg:application-1",
        jobUrl: downloadPayload.jobUrl,
        companyName: downloadPayload.companyName,
        jobTitle: downloadPayload.jobTitle,
        appliedAt: "2026-11-09T20:00:00.000Z",
      })
      .expect(200);

    expect(applied.body).toMatchObject({
      matched: true,
      updated: true,
      eventId: "event-1",
      status: "APPLIED",
    });
  });

  it("updates and returns the canonical exact-URL winner after a concurrent unique conflict", async () => {
    const originalAppliedAt = new Date("2026-09-14T12:00:00.000Z");
    const updatedWinner = {
      ...resumeEvent("APPLIED", originalAppliedAt),
      jobDescription: "Caller JD",
      resumeFilename: "Acme_Engineer_Jared Michael Blatt.pdf",
      sourceEvent: "jerry_tailored_resume",
      resumeFileSize: 6,
      resumeMimeType: "application/pdf",
      resumeStoredAt: new Date("2026-09-15T20:00:00.000Z"),
      screenshotSize: 2,
      screenshotMime: "image/png",
      resumeScreenshotSize: 2,
      resumeScreenshotMime: "image/jpeg",
    };
    mocks.tailoredResumeEvent.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "event-1" });
    mocks.tailoredResumeEvent.findUnique.mockResolvedValue(null);
    mocks.tailoredResumeEvent.upsert.mockRejectedValue({
      code: "P2002",
      meta: { target: ["userId", "jobUrl"] },
    });
    mocks.tailoredResumeEvent.update.mockResolvedValue(updatedWinner);

    const response = await request(createTestApp())
      .post("/extension/resume-download")
      .send({
        ...downloadPayload,
        jobDescription: "Caller JD",
        resumeFilename: "Caller%2520Resume.docx",
        sourceEvent: "jerry_tailored_resume",
        resumeFile: {
          filename: "C:\\downloads\\Caller%20Resume.docx",
          mimeType: "application/pdf",
          base64: "cmVzdW1l",
        },
        jdScreenshot: { mimeType: "image/png", base64: "amQ=" },
        resumeScreenshot: { mimeType: "image/jpeg", base64: "cnM=" },
        resumeJson: { version: 2 },
      })
      .expect(200);

    expect(mocks.tailoredResumeEvent.findFirst).toHaveBeenNthCalledWith(2, {
      where: {
        userId: "user-1",
        jobUrl: "https://jobs.acme.test/engineer",
      },
      select: { id: true },
    });
    expect(mocks.tailoredResumeEvent.update).toHaveBeenCalledWith({
      where: { id: "event-1" },
      data: expect.objectContaining({
        jobDescription: "Caller JD",
        resumeFilename: "Acme_Engineer_Jared Michael Blatt.pdf",
        sourceEvent: "jerry_tailored_resume",
        resumeFile: Buffer.from("resume"),
        resumeFileSize: 6,
        screenshot: Buffer.from("jd"),
        screenshotSize: 2,
        resumeScreenshot: Buffer.from("rs"),
        resumeScreenshotSize: 2,
        resumeJson: { version: 2 },
      }),
      select: expect.any(Object),
    });
    const recoveryUpdate = mocks.tailoredResumeEvent.update.mock.calls[0]![0].data;
    expect(recoveryUpdate).not.toHaveProperty("status");
    expect(recoveryUpdate).not.toHaveProperty("appliedAt");
    expect(recoveryUpdate).not.toHaveProperty("idempotencyKey");
    expect(response.body).toMatchObject({
      created: false,
      event: {
        id: "event-1",
        status: "APPLIED",
        appliedAt: originalAppliedAt.toISOString(),
        resumeFilename: "Acme_Engineer_Jared Michael Blatt.pdf",
        sourceEvent: "jerry_tailored_resume",
        hasResumeFile: true,
        hasJdScreenshot: true,
        hasResumeScreenshot: true,
      },
    });
  });

  it("does not regress an APPLIED record when its resume is downloaded again", async () => {
    const originalAppliedAt = new Date("2026-09-14T12:00:00.000Z");
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({ idempotencyKey: "tailor:existing" });
    mocks.tailoredResumeEvent.findUnique.mockResolvedValue({ id: "event-1" });
    mocks.tailoredResumeEvent.upsert.mockResolvedValue(resumeEvent("APPLIED", originalAppliedAt));

    await request(createTestApp())
      .post("/extension/resume-download")
      .send({
        ...downloadPayload,
        idempotencyKey: "tailor:redownload",
        appliedAt: "2026-09-15T19:00:00.000Z",
      })
      .expect(200);

    const operation = mocks.tailoredResumeEvent.upsert.mock.calls[0]![0];
    expect(operation.update).not.toHaveProperty("status");
    expect(operation.update).not.toHaveProperty("appliedAt");
    expect(operation.update.resumeFilename).toBe(
      "Acme_Engineer_Jared Michael Blatt.docx",
    );
    expect(mocks.syncBoardItemToApplicationStatus).toHaveBeenCalledWith(
      "user-1",
      "event-1",
      "APPLIED",
    );
  });

  it("prefers and atomically transitions a TAILORED company/title match", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({ id: "event-1", status: "TAILORED" });
    mocks.tailoredResumeEvent.updateMany.mockResolvedValue({ count: 1 });
    mocks.tailoredResumeEvent.findUnique.mockResolvedValue({ id: "event-1", status: "APPLIED" });

    const response = await request(createTestApp())
      .post("/extension/application-submitted")
      .send({
        companyName: "Acme",
        jobTitle: "Engineer",
        appliedAt: "2026-09-15T19:00:00.000Z",
      })
      .expect(200);

    expect(mocks.tailoredResumeEvent.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    }));
    expect(mocks.tailoredResumeEvent.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "event-1", userId: "user-1", status: "TAILORED" },
      data: expect.objectContaining({
        status: "APPLIED",
        appliedAt: new Date("2026-09-15T19:00:00.000Z"),
      }),
    }));
    expect(response.body).toMatchObject({ matched: true, updated: true, status: "APPLIED" });
  });

  it("does not match an older same-company role when a different URL is supplied", async () => {
    mocks.tailoredResumeEvent.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "event-1",
        jobUrl: "https://jobs.acme.test/engineer",
        jobTitle: "Engineer",
        status: "TAILORED",
      });

    const response = await request(createTestApp())
      .post("/extension/application-submitted")
      .send({
        companyName: "Acme",
        jobTitle: "Engineer",
        jobUrl: "https://jobs.acme.test/engineer-2",
        appliedAt: "2026-09-15T19:00:00.000Z",
      })
      .expect(200);

    expect(mocks.tailoredResumeEvent.findFirst).toHaveBeenCalledTimes(2);
    expect(mocks.tailoredResumeEvent.findFirst.mock.calls).not.toEqual(
      expect.arrayContaining([
        [expect.objectContaining({
          where: expect.objectContaining({
            jobTitle: expect.any(Object),
          }),
        })],
      ]),
    );
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.tailoredResumeEvent.updateMany).not.toHaveBeenCalled();
    expect(response.body).toMatchObject({
      matched: false,
      updated: false,
      needsApproval: true,
      existingJobUrl: "https://jobs.acme.test/engineer",
    });
  });

  it.each(["APPLIED", "SCREENING"] as const)(
    "treats %s submission retries as no-ops",
    async (status) => {
      mocks.tailoredResumeEvent.findUnique.mockResolvedValue({ id: "event-1", status });

      const response = await request(createTestApp())
        .post("/extension/application-submitted")
        .send({
          idempotencyKey: "tailor:event-1",
          appliedAt: "2026-09-16T19:00:00.000Z",
        })
        .expect(200);

      expect(mocks.transaction).not.toHaveBeenCalled();
      expect(mocks.tailoredResumeEvent.updateMany).not.toHaveBeenCalled();
      expect(response.body).toMatchObject({ matched: true, updated: false, status });
    },
  );

  it("finds tailored company history without reporting it as applied", async () => {
    mocks.queryRaw.mockResolvedValue([
      {
        companyName: "Acme",
        jobTitle: "Engineer",
        jobUrl: "https://jobs.acme.test/engineer",
        status: "TAILORED",
        appliedAt: null,
      },
    ]);

    const response = await request(createTestApp())
      .get("/extension/company-lookup?companyName=Acme")
      .expect(200);

    expect(response.body).toMatchObject({
      found: true,
      companyName: "Acme",
      anyApplied: false,
    });
    expect(response.body.jobs).toHaveLength(1);
    expect(response.body.jobs[0].status).toBe("TAILORED");
  });

  it("keeps manual and PATCH dates empty while a role is TAILORED", async () => {
    mocks.tailoredResumeEvent.create.mockResolvedValue(resumeEvent("TAILORED"));

    await request(createTestApp())
      .post("/resume-events")
      .send({
        companyName: "Acme",
        jobTitle: "Engineer",
        status: "TAILORED",
        appliedAt: "2026-09-15T19:00:00.000Z",
      })
      .expect(201);

    expect(mocks.tailoredResumeEvent.create.mock.calls[0]![0].data).toMatchObject({
      status: "TAILORED",
      appliedAt: null,
    });

    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({
      id: "event-1",
      status: "APPLIED",
      appliedAt: new Date("2026-09-14T12:00:00.000Z"),
    });
    mocks.tailoredResumeEvent.update.mockResolvedValue(resumeEvent("TAILORED"));

    await request(createTestApp())
      .patch("/resume-events/event-1")
      .send({
        status: "TAILORED",
        appliedAt: "2026-09-15T19:00:00.000Z",
      })
      .expect(200);

    expect(mocks.tailoredResumeEvent.update.mock.calls[0]![0].data).toMatchObject({
      status: "TAILORED",
      appliedAt: null,
    });
  }, 15_000);

  it("canonicalizes manual DOCX creation and PDF PATCH replacement", async () => {
    mocks.tailoredResumeEvent.create.mockResolvedValue({
      ...resumeEvent("APPLIED", new Date()),
      companyName: "Acme Corp",
      jobTitle: "Senior Engineer",
      resumeFilename: "Acme Corp_Senior Engineer_Jared Michael Blatt.docx",
    });

    await request(createTestApp())
      .post("/resume-events")
      .send({
        companyName: "Acme, Corp.",
        jobTitle: "Senior%2520Engineer",
        resumeFilename: "manual.pdf",
        resumeFile: {
          filename: "manual.pdf",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          base64: "ZG9jeA==",
        },
      })
      .expect(201);

    expect(mocks.tailoredResumeEvent.create.mock.calls[0]![0].data).toMatchObject({
      resumeFilename: "Acme Corp_Senior Engineer_Jared Michael Blatt.docx",
      resumeMimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({
      id: "event-1",
      status: "APPLIED",
      appliedAt: new Date(),
      companyName: "Acme",
      jobTitle: "Engineer",
      resumeFilename: "legacy.docx",
      resumeMimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    mocks.tailoredResumeEvent.update.mockResolvedValue({
      ...resumeEvent("APPLIED", new Date()),
      companyName: "Acme",
      jobTitle: "Staff Engineer",
      resumeFilename: "Acme_Staff Engineer_Jared Michael Blatt.pdf",
      resumeMimeType: "application/pdf",
      resumeFileSize: 3,
    });

    await request(createTestApp())
      .patch("/resume-events/event-1")
      .send({
        jobTitle: "Staff Engineer",
        resumeFilename: "wrong.docx",
        resumeFile: {
          filename: "wrong%2520name.docx",
          mimeType: "application/pdf",
          base64: "cGRm",
        },
      })
      .expect(200);

    expect(mocks.tailoredResumeEvent.update.mock.calls[0]![0].data).toMatchObject({
      resumeFilename: "Acme_Staff Engineer_Jared Michael Blatt.pdf",
      resumeMimeType: "application/pdf",
      resumeFile: Buffer.from("pdf"),
    });
  });

  it("preserves known file type on filename-only edits", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({
      id: "event-1",
      status: "APPLIED",
      appliedAt: new Date(),
      companyName: "Acme",
      jobTitle: "Engineer",
      resumeFilename: "legacy.docx",
      resumeMimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    mocks.tailoredResumeEvent.update.mockResolvedValue(resumeEvent("APPLIED", new Date()));

    await request(createTestApp())
      .patch("/resume-events/event-1")
      .send({ resumeFilename: "please-change-to.pdf" })
      .expect(200);

    expect(mocks.tailoredResumeEvent.update.mock.calls[0]![0].data.resumeFilename).toBe(
      "Acme_Engineer_Jared Michael Blatt.docx",
    );
    expect(mocks.tailoredResumeEvent.update.mock.calls[0]![0].data).not.toHaveProperty(
      "resumeMimeType",
    );
  });

  it("lazily canonicalizes stored downloads and sends a single-encoded filename", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({
      id: "event-1",
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      extractedCompanyName: "",
      extractedJobTitle: "",
      resumeFilename: "Acme_Senior%2520Engineer.pdf",
      resumeJson: null,
      resumeFile: Buffer.from("pdf"),
      resumeMimeType: "application/pdf",
      resumeFileSize: 3,
    });
    mocks.tailoredResumeEvent.update.mockResolvedValue({});

    const response = await request(createTestApp())
      .get("/resume-events/event-1/download")
      .expect(200)
      .expect("Content-Type", /application\/pdf/);

    const canonical = "Acme_Senior Engineer_Jared Michael Blatt.pdf";
    expect(mocks.tailoredResumeEvent.update).toHaveBeenCalledWith({
      where: { id: "event-1" },
      data: { resumeFilename: canonical },
    });
    expect(response.headers["content-disposition"]).toContain(`filename="${canonical}"`);
    expect(response.headers["content-disposition"]).toContain(
      "filename*=UTF-8''Acme_Senior%20Engineer_Jared%20Michael%20Blatt.pdf",
    );
    expect(response.headers["content-disposition"]).not.toContain("%2520");
  });

  it("downloads a PDF payload as a PDF even when the stored name says docx", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({
      id: "event-1",
      userId: "user-1",
      companyName: "Machinify",
      jobTitle: "Senior Software Engineer",
      extractedCompanyName: "",
      extractedJobTitle: "",
      resumeFilename: "Machinify_Senior Software Engineer_Jared Michael Blatt.docx",
      resumeJson: null,
      resumeFile: Buffer.from("%PDF-1.7\nresume"),
      resumeMimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      resumeFileSize: 16,
    });
    mocks.tailoredResumeEvent.update.mockResolvedValue({});

    const response = await request(createTestApp())
      .get("/resume-events/event-1/download")
      .expect(200)
      .expect("Content-Type", /application\/pdf/);

    const canonical = "Machinify_Senior Software Engineer_Jared Michael Blatt.pdf";
    expect(response.headers["content-disposition"]).toContain(`filename="${canonical}"`);
    expect(mocks.tailoredResumeEvent.update).toHaveBeenCalledWith({
      where: { id: "event-1" },
      data: {
        resumeFilename: canonical,
        resumeMimeType: "application/pdf",
      },
    });
  });
});

describe("extension application removal", () => {
  it("deletes the extension's application and the board card that hangs off it", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({
      id: "event-1",
      sourceEvent: "cgg_autobid_submitted",
      idempotencyKey: "cgg:abc",
    });
    mocks.tailoredResumeEvent.delete.mockResolvedValue({ id: "event-1" });

    const response = await request(createTestApp())
      .post("/extension/application-removed")
      .send({ eventId: "event-1", idempotencyKey: "cgg:abc" })
      .expect(200);

    expect(response.body).toEqual({ deleted: true, eventId: "event-1" });
    expect(mocks.tailoredResumeEvent.delete).toHaveBeenCalledWith({ where: { id: "event-1" } });
  });

  it("finds the application by its idempotency key when the stored id is missing", async () => {
    mocks.tailoredResumeEvent.findUnique.mockResolvedValue({
      id: "event-2",
      sourceEvent: "cgg_autobid_submitted",
      idempotencyKey: "cgg:def",
    });
    mocks.tailoredResumeEvent.delete.mockResolvedValue({ id: "event-2" });

    const response = await request(createTestApp())
      .post("/extension/application-removed")
      .send({ idempotencyKey: "cgg:def" })
      .expect(200);

    expect(response.body.deleted).toBe(true);
    expect(mocks.tailoredResumeEvent.findUnique).toHaveBeenCalledWith({
      where: { userId_idempotencyKey: { userId: "user-1", idempotencyKey: "cgg:def" } },
      select: { id: true, sourceEvent: true, idempotencyKey: true },
    });
  });

  it("does not delete a resume the extension did not create", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue({
      id: "event-3",
      sourceEvent: "jerry_tailored_resume",
      idempotencyKey: "jerry:1",
    });

    const response = await request(createTestApp())
      .post("/extension/application-removed")
      .send({ eventId: "event-3" })
      .expect(200);

    expect(response.body).toEqual({ deleted: false, reason: "not-extension", eventId: "event-3" });
    expect(mocks.tailoredResumeEvent.delete).not.toHaveBeenCalled();
  });

  it("reports a missing application instead of failing the status change", async () => {
    mocks.tailoredResumeEvent.findFirst.mockResolvedValue(null);
    mocks.tailoredResumeEvent.findUnique.mockResolvedValue(null);

    const response = await request(createTestApp())
      .post("/extension/application-removed")
      .send({ eventId: "gone", idempotencyKey: "cgg:gone" })
      .expect(200);

    expect(response.body).toEqual({ deleted: false, reason: "not-found" });
    expect(mocks.tailoredResumeEvent.delete).not.toHaveBeenCalled();
  });
});

describe("applied company extract", () => {
  beforeEach(() => {
    mocks.prisma.user.findMany.mockResolvedValue([
      { id: "user-1", email: "user@example.test", displayName: null, role: "user" },
    ]);
  });

  it("returns a unique company list for applied-or-later history", async () => {
    mocks.tailoredResumeEvent.findMany.mockResolvedValue([
      { companyName: "Beta Labs", extractedCompanyName: "" },
      { companyName: "acme", extractedCompanyName: "Ignored" },
      { companyName: "Acme", extractedCompanyName: "" },
      { companyName: "", extractedCompanyName: "Northwind" },
      { companyName: "   ", extractedCompanyName: "" },
    ]);

    const response = await request(createTestApp())
      .get("/resume-events/applied-companies")
      .expect(200);

    expect(response.body).toEqual({
      companies: ["Acme", "Beta Labs", "Northwind"],
      total: 3,
    });
    const where = mocks.tailoredResumeEvent.findMany.mock.calls[0]?.[0].where;
    const statusFilter = where.AND.find((clause: { status?: { in?: string[] } }) => clause.status?.in);
    expect(statusFilter.status.in).toEqual(expect.arrayContaining(["APPLIED", "OFFER", "WITHDRAWN"]));
    expect(statusFilter.status.in).not.toContain("TAILORED");
  });

  it("keeps a narrower applied status and ignores tailored-only filters", async () => {
    mocks.tailoredResumeEvent.findMany.mockResolvedValue([]);

    await request(createTestApp())
      .get("/resume-events/applied-companies?status=SCREENING")
      .expect(200);

    const screeningWhere = mocks.tailoredResumeEvent.findMany.mock.calls[0]?.[0].where;
    expect(JSON.stringify(screeningWhere)).toContain("SCREENING");
    expect(JSON.stringify(screeningWhere)).not.toContain("TAILORED");

    mocks.tailoredResumeEvent.findMany.mockClear();
    await request(createTestApp())
      .get("/resume-events/applied-companies?status=TAILORED")
      .expect(200);

    const tailoredWhere = mocks.tailoredResumeEvent.findMany.mock.calls[0]?.[0].where;
    const statusFilter = tailoredWhere.AND.find((clause: { status?: { in?: string[] } }) => clause.status?.in);
    expect(statusFilter.status.in).toContain("APPLIED");
    expect(statusFilter.status.in).not.toContain("TAILORED");
  });
});
