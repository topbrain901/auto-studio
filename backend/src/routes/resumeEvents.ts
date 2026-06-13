import { Router } from "express";
import type { Prisma } from "@prisma/client";
import {
  applicationSubmittedSchema,
  interviewRoundSchema,
  manualResumeEventSchema,
  resumeDownloadEventSchema,
  resumeEventQuerySchema,
  updateApplicationSchema,
  updateInterviewRoundSchema,
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type InterviewRoundType,
  type ResumeDownloadEventInput,
} from "@rorex/shared";
import { nanoid } from "nanoid";
import { prisma } from "../db.js";
import { requireAuth, requireExtensionAuth } from "../auth/middleware.js";
import { buildResumeDocx } from "../utils/docxWriter.js";
import { resumeEventDtoSelect, toResumeEventDto } from "../utils/resumeEvent.js";

const RESUME_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_RESUME_FILE_BYTES = 6 * 1024 * 1024;
const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;

const TERMINAL_STATUSES: ApplicationStatus[] = ["OFFER", "REJECTED", "GHOSTED", "WITHDRAWN"];
const ROUND_TYPE_STATUS: Partial<Record<InterviewRoundType, ApplicationStatus>> = {
  SCREENING: "SCREENING",
  HR: "HR_CALL",
  TECHNICAL: "TECHNICAL",
  FINAL: "FINAL",
};

function statusRank(status: ApplicationStatus) {
  return APPLICATION_STATUSES.indexOf(status);
}

function normalizeDigits(value: string) {
  return value.replace(/\D/g, "");
}

function textContains(value: string | undefined): Prisma.StringFilter | undefined {
  const trimmed = value?.trim();
  return trimmed ? { contains: trimmed, mode: "insensitive" } : undefined;
}

function buildWhere(
  userId: string,
  query: ReturnType<typeof resumeEventQuerySchema.parse>,
  phoneMatchIds: string[] = [],
): Prisma.TailoredResumeEventWhereInput {
  const where: Prisma.TailoredResumeEventWhereInput = { userId };
  const and: Prisma.TailoredResumeEventWhereInput[] = [];

  if (query.q?.trim()) {
    const q = query.q.trim();
    const or: Prisma.TailoredResumeEventWhereInput[] = [
      { companyName: { contains: q, mode: "insensitive" } },
      { jobTitle: { contains: q, mode: "insensitive" } },
      { jobDescription: { contains: q, mode: "insensitive" } },
      { recruiterPhone: { contains: q, mode: "insensitive" } },
      { recruiterName: { contains: q, mode: "insensitive" } },
      { recruiterEmail: { contains: q, mode: "insensitive" } },
      { resumeFilename: { contains: q, mode: "insensitive" } },
      { extractedCompanyName: { contains: q, mode: "insensitive" } },
      { extractedJobTitle: { contains: q, mode: "insensitive" } },
      { keywords: { has: q } },
    ];
    if (phoneMatchIds.length) or.push({ id: { in: phoneMatchIds } });
    and.push({ OR: or });
  }

  if (query.status) and.push({ status: query.status });

  const company = textContains(query.company);
  if (company) and.push({ companyName: company });

  const title = textContains(query.title);
  if (title) and.push({ jobTitle: title });

  if (query.keyword?.trim()) and.push({ keywords: { has: query.keyword.trim() } });
  if (query.hasPhone === true) and.push({ recruiterPhone: { not: "" } });
  if (query.hasPhone === false) and.push({ recruiterPhone: "" });

  if (query.dateFrom || query.dateTo) {
    and.push({
      createdAt: {
        gte: query.dateFrom ? new Date(query.dateFrom) : undefined,
        lte: query.dateTo ? new Date(query.dateTo) : undefined,
      },
    });
  }

  if (and.length) where.AND = and;
  return where;
}

function orderBy(sort: string): Prisma.TailoredResumeEventOrderByWithRelationInput {
  if (sort === "oldest") return { createdAt: "asc" };
  if (sort === "company") return { companyName: "asc" };
  if (sort === "title") return { jobTitle: "asc" };
  return { createdAt: "desc" };
}

function decodeScreenshot(file: { base64: string; mimeType: string } | undefined) {
  if (!file) return null;
  const bytes = Buffer.from(file.base64, "base64");
  if (!bytes.length) throw new Error("Screenshot is empty.");
  if (bytes.length > MAX_SCREENSHOT_BYTES) throw new Error("Screenshot is too large.");
  return { bytes, mimeType: file.mimeType, size: bytes.length };
}

function decodeResumeFile(file: ResumeDownloadEventInput["resumeFile"], fallbackFilename: string) {
  if (!file) return null;

  const bytes = Buffer.from(file.base64, "base64");
  if (!bytes.length) throw new Error("Resume file is empty.");
  if (bytes.length > MAX_RESUME_FILE_BYTES) throw new Error("Resume file is too large.");

  return {
    bytes,
    filename: file.filename || fallbackFilename,
    mimeType: file.mimeType || RESUME_DOCX_MIME,
    size: bytes.length,
    storedAt: new Date(),
  };
}

function contentDisposition(filename: string) {
  const fallback = (filename || "resume.docx").replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename || "resume.docx")}`;
}

function sanitizeFilenamePart(value: string) {
  return value
    .replace(/[\\/:*?"<>|#,;!@#$%^&+=]+/g, "")
    .replace(/[.,()-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function defaultResumeFilename(companyName: string, jobTitle: string) {
  const company = sanitizeFilenamePart(companyName) || "Company";
  const title = sanitizeFilenamePart(jobTitle) || "Role";
  return `${company}_${title}_manual.docx`;
}

function isUniqueJobUrlConflict(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const maybePrisma = error as { code?: unknown; meta?: { target?: unknown } };
  const target = Array.isArray(maybePrisma.meta?.target) ? maybePrisma.meta.target.join(",") : String(maybePrisma.meta?.target || "");
  return maybePrisma.code === "P2002" && target.includes("jobUrl");
}

export const resumeEventsRouter = Router();

function isValidUrl(raw: string) {
  try { new URL(raw); return true; } catch { return false; }
}

resumeEventsRouter.post("/extension/resume-download", requireExtensionAuth, async (req, res, next) => {
  try {
    const input = resumeDownloadEventSchema.parse(req.body);

    // Require a non-empty, valid job URL so every record is identifiable.
    const jobUrl = (input.jobUrl || "").trim();
    if (!jobUrl) {
      res.status(400).json({ error: "jobUrl is required." });
      return;
    }
    if (!isValidUrl(jobUrl)) {
      res.status(400).json({ error: "jobUrl is not a valid URL." });
      return;
    }

    const userId = req.user!.id;

    // If a record already exists for this user + URL, reuse its idempotencyKey
    // so the upsert below updates rather than inserts a duplicate row.
    // This enforces per-user URL uniqueness at the application layer (the DB
    // partial unique index is the backstop for concurrent writes).
    let idempotencyKey = input.idempotencyKey;
    const existing = await prisma.tailoredResumeEvent.findFirst({
      where: { userId, jobUrl },
      select: { idempotencyKey: true },
      orderBy: { createdAt: "desc" },
    });
    if (existing) {
      idempotencyKey = existing.idempotencyKey;
    }

    const resumeFile = decodeResumeFile(input.resumeFile, input.resumeFilename);
    const jdScreenshot = decodeScreenshot(input.jdScreenshot);
    const resumeScreenshot = decodeScreenshot(input.resumeScreenshot);
    const screenshotCreate = jdScreenshot
      ? { screenshot: jdScreenshot.bytes, screenshotMime: jdScreenshot.mimeType, screenshotSize: jdScreenshot.size }
      : {};
    const screenshotUpdate = jdScreenshot
      ? { screenshot: jdScreenshot.bytes, screenshotMime: jdScreenshot.mimeType, screenshotSize: jdScreenshot.size }
      : {};
    const resumeScreenshotCreate = resumeScreenshot
      ? {
          resumeScreenshot: resumeScreenshot.bytes,
          resumeScreenshotMime: resumeScreenshot.mimeType,
          resumeScreenshotSize: resumeScreenshot.size,
        }
      : {};
    const resumeScreenshotUpdate = resumeScreenshot
      ? {
          resumeScreenshot: resumeScreenshot.bytes,
          resumeScreenshotMime: resumeScreenshot.mimeType,
          resumeScreenshotSize: resumeScreenshot.size,
        }
      : {};
    const resumeFileCreate = resumeFile
      ? {
          resumeFile: resumeFile.bytes,
          resumeMimeType: resumeFile.mimeType,
          resumeFileSize: resumeFile.size,
          resumeStoredAt: resumeFile.storedAt,
        }
      : {};
    const resumeFileUpdate = resumeFile
      ? {
          resumeFile: resumeFile.bytes,
          resumeMimeType: resumeFile.mimeType,
          resumeFileSize: resumeFile.size,
          resumeStoredAt: resumeFile.storedAt,
        }
      : {};
    const appliedAt = input.appliedAt ? new Date(input.appliedAt) : null;
    const statusOnCreate = appliedAt ? ("APPLIED" as ApplicationStatus) : undefined;
    const event = await prisma.tailoredResumeEvent.upsert({
      where: {
        userId_idempotencyKey: {
          userId,
          idempotencyKey,
        },
      },
      create: {
        userId,
        jobUrl,
        jobDescription: input.jobDescription || "",
        companyName: input.companyName || input.extractedCompanyName || "",
        jobTitle: input.jobTitle || input.extractedJobTitle || "",
        recruiterPhone: input.recruiterPhone || "",
        recruiterName: input.recruiterName ?? null,
        recruiterEmail: input.recruiterEmail?.trim() || null,
        status: statusOnCreate,
        appliedAt,
        statusUpdatedAt: appliedAt ?? undefined,
        resumeFilename: input.resumeFilename,
        downloadId: input.downloadId == null ? null : String(input.downloadId),
        sourceEvent: input.sourceEvent,
        extractedCompanyName: input.extractedCompanyName || "",
        extractedJobTitle: input.extractedJobTitle || "",
        keywords: input.keywords,
        fromCache: input.fromCache,
        skippedDownload: input.skippedDownload,
        ...resumeFileCreate,
        ...screenshotCreate,
        ...resumeScreenshotCreate,
        resumeJson: input.resumeJson ? (input.resumeJson as Prisma.InputJsonValue) : undefined,
        idempotencyKey,
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
      },
      update: {
        jobUrl,
        jobDescription: input.jobDescription || undefined,
        companyName: input.companyName || input.extractedCompanyName || undefined,
        jobTitle: input.jobTitle || input.extractedJobTitle || undefined,
        recruiterPhone: input.recruiterPhone || undefined,
        recruiterName: input.recruiterName ?? undefined,
        recruiterEmail: input.recruiterEmail?.trim() || undefined,
        ...(appliedAt
          ? { status: "APPLIED" as ApplicationStatus, appliedAt, statusUpdatedAt: new Date() }
          : {}),
        resumeFilename: input.resumeFilename,
        downloadId: input.downloadId == null ? null : String(input.downloadId),
        sourceEvent: input.sourceEvent,
        extractedCompanyName: input.extractedCompanyName || undefined,
        extractedJobTitle: input.extractedJobTitle || undefined,
        keywords: input.keywords,
        fromCache: input.fromCache,
        skippedDownload: input.skippedDownload,
        ...resumeFileUpdate,
        ...screenshotUpdate,
        ...resumeScreenshotUpdate,
        resumeJson: input.resumeJson ? (input.resumeJson as Prisma.InputJsonValue) : undefined,
      },
      select: resumeEventDtoSelect,
    });

    res.status(201).json({ event: toResumeEventDto(event) });
  } catch (error) {
    if (isUniqueJobUrlConflict(error)) {
      res.status(409).json({ error: "This JD URL is already saved." });
      return;
    }
    next(error);
  }
});

async function sendStoredImage(
  res: import("express").Response,
  bytes: Buffer | Uint8Array | null,
  mime: string | null,
  filename: string,
) {
  if (!bytes) {
    res.status(404).json({ error: "Image not stored for this event." });
    return;
  }
  res.setHeader("Content-Type", mime || "image/jpeg");
  res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
  res.send(Buffer.from(bytes));
}

resumeEventsRouter.get("/resume-events/:id/jd-screenshot", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const event = await prisma.tailoredResumeEvent.findFirst({
      where: { id, userId: req.user!.id },
      select: { screenshot: true, screenshotMime: true, companyName: true },
    });
    if (!event) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }
    await sendStoredImage(res, event.screenshot, event.screenshotMime, `${event.companyName || "jd"}-screenshot.jpg`);
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.get("/resume-events/:id/resume-screenshot", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const event = await prisma.tailoredResumeEvent.findFirst({
      where: { id, userId: req.user!.id },
      select: { resumeScreenshot: true, resumeScreenshotMime: true, companyName: true },
    });
    if (!event) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }
    await sendStoredImage(res, event.resumeScreenshot, event.resumeScreenshotMime, `${event.companyName || "resume"}-preview.jpg`);
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.get("/resume-events/:id/download", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const event = await prisma.tailoredResumeEvent.findFirst({
      where: { id, userId: req.user!.id },
      select: {
        resumeFilename: true,
        resumeJson: true,
        resumeFile: true,
        resumeMimeType: true,
        resumeFileSize: true,
      },
    });
    if (!event) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }

    if (event.resumeFile) {
      res.setHeader("Content-Type", event.resumeMimeType || RESUME_DOCX_MIME);
      res.setHeader("Content-Disposition", contentDisposition(event.resumeFilename));
      if (event.resumeFileSize) res.setHeader("Content-Length", String(event.resumeFileSize));
      res.send(Buffer.from(event.resumeFile));
      return;
    }

    if (event.resumeJson) {
      const bytes = buildResumeDocx(event.resumeJson);
      res.setHeader("Content-Type", RESUME_DOCX_MIME);
      res.setHeader("Content-Disposition", contentDisposition(event.resumeFilename));
      res.setHeader("Content-Length", String(bytes.length));
      res.send(Buffer.from(bytes));
      return;
    }

    res.status(404).json({ error: "Resume file not stored for this event." });
  } catch (error) {
    next(error);
  }
});

async function findPhoneMatchIds(userId: string, q: string | undefined): Promise<string[]> {
  const digits = normalizeDigits(q?.trim() || "");
  if (digits.length < 4) return [];
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "TailoredResumeEvent"
    WHERE "userId" = ${userId}
      AND "recruiterPhone" <> ''
      AND regexp_replace("recruiterPhone", '[^0-9]', '', 'g') LIKE ${`%${digits}%`}
  `;
  return rows.map((row) => row.id);
}

resumeEventsRouter.get("/resume-events", requireAuth, async (req, res, next) => {
  try {
    const query = resumeEventQuerySchema.parse(req.query);
    const phoneMatchIds = await findPhoneMatchIds(req.user!.id, query.q);
    const where = buildWhere(req.user!.id, query, phoneMatchIds);
    const skip = (query.page - 1) * query.pageSize;
    const [total, events] = await prisma.$transaction([
      prisma.tailoredResumeEvent.count({ where }),
      prisma.tailoredResumeEvent.findMany({
        where,
        orderBy: orderBy(query.sort),
        skip,
        take: query.pageSize,
        select: resumeEventDtoSelect,
      }),
    ]);

    res.json({
      events: events.map(toResumeEventDto),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.post("/resume-events", requireAuth, async (req, res, next) => {
  try {
    const input = manualResumeEventSchema.parse(req.body);
    const status = input.status || "TAILORED";
    const appliedAt = input.appliedAt ? new Date(input.appliedAt) : status === "APPLIED" ? new Date() : null;
    const event = await prisma.tailoredResumeEvent.create({
      data: {
        userId: req.user!.id,
        jobUrl: input.jobUrl || "",
        jobDescription: input.jobDescription || "",
        companyName: input.companyName,
        jobTitle: input.jobTitle,
        recruiterPhone: input.recruiterPhone || "",
        recruiterName: input.recruiterName?.trim() || null,
        recruiterEmail: input.recruiterEmail?.trim() || null,
        status,
        appliedAt,
        statusUpdatedAt: status !== "TAILORED" || appliedAt ? new Date() : null,
        notes: input.notes ?? null,
        resumeFilename: input.resumeFilename?.trim() || defaultResumeFilename(input.companyName, input.jobTitle),
        downloadId: null,
        sourceEvent: "manual_entry",
        extractedCompanyName: "",
        extractedJobTitle: "",
        keywords: [],
        fromCache: false,
        skippedDownload: true,
        idempotencyKey: `manual:${nanoid()}`,
        occurredAt: new Date(),
      },
      select: resumeEventDtoSelect,
    });
    res.status(201).json({ event: toResumeEventDto(event) });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.get("/resume-events/:id", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const event = await prisma.tailoredResumeEvent.findFirst({
      where: { id, userId: req.user!.id },
      select: resumeEventDtoSelect,
    });
    if (!event) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }
    res.json({ event: toResumeEventDto(event) });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.post("/extension/application-submitted", requireExtensionAuth, async (req, res, next) => {
  try {
    const input = applicationSubmittedSchema.parse(req.body);
    const userId = req.user!.id;
    const matchSelect = { id: true, status: true } as const;

    let event: { id: string; status: ApplicationStatus } | null = null;
    if (input.idempotencyKey) {
      event = await prisma.tailoredResumeEvent.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
        select: matchSelect,
      });
    }
    if (!event && input.jobUrl) {
      event = await prisma.tailoredResumeEvent.findFirst({
        where: { userId, jobUrl: input.jobUrl },
        orderBy: { createdAt: "desc" },
        select: matchSelect,
      });
    }
    if (!event && input.companyName && input.jobTitle) {
      event = await prisma.tailoredResumeEvent.findFirst({
        where: {
          userId,
          companyName: { equals: input.companyName, mode: "insensitive" },
          jobTitle: { equals: input.jobTitle, mode: "insensitive" },
        },
        orderBy: { createdAt: "desc" },
        select: matchSelect,
      });
    }

    if (!event) {
      // 2xx on purpose: a missing match must not keep the extension retry queue looping.
      res.status(200).json({ matched: false, updated: false });
      return;
    }

    if (event.status !== "TAILORED") {
      res.status(200).json({ matched: true, updated: false, eventId: event.id, status: event.status });
      return;
    }

    const updated = await prisma.tailoredResumeEvent.update({
      where: { id: event.id },
      data: {
        status: "APPLIED",
        appliedAt: input.appliedAt ? new Date(input.appliedAt) : new Date(),
        statusUpdatedAt: new Date(),
      },
      select: matchSelect,
    });
    res.status(200).json({ matched: true, updated: true, eventId: updated.id, status: updated.status });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.patch("/resume-events/:id", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const input = updateApplicationSchema.parse(req.body);
    const existing = await prisma.tailoredResumeEvent.findFirst({
      where: { id, userId: req.user!.id },
      select: { id: true, status: true, appliedAt: true },
    });
    if (!existing) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }

    const data: Prisma.TailoredResumeEventUpdateInput = {};
    if (input.jobUrl !== undefined) data.jobUrl = input.jobUrl;
    if (input.jobDescription !== undefined) data.jobDescription = input.jobDescription;
    if (input.companyName !== undefined) data.companyName = input.companyName;
    if (input.jobTitle !== undefined) data.jobTitle = input.jobTitle;
    if (input.status !== undefined && input.status !== existing.status) {
      data.status = input.status;
      data.statusUpdatedAt = new Date();
      if (input.status === "APPLIED" && !existing.appliedAt) data.appliedAt = new Date();
    }
    if (input.appliedAt !== undefined) data.appliedAt = input.appliedAt ? new Date(input.appliedAt) : null;
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.recruiterName !== undefined) data.recruiterName = input.recruiterName;
    if (input.recruiterEmail !== undefined) data.recruiterEmail = input.recruiterEmail;
    if (input.recruiterPhone !== undefined) data.recruiterPhone = input.recruiterPhone;
    if (input.resumeFilename !== undefined) data.resumeFilename = input.resumeFilename;

    const event = await prisma.tailoredResumeEvent.update({
      where: { id: existing.id },
      data,
      select: resumeEventDtoSelect,
    });
    res.json({ event: toResumeEventDto(event) });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.delete("/resume-events/:id", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const existing = await prisma.tailoredResumeEvent.findFirst({
      where: { id, userId: req.user!.id },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }

    await prisma.tailoredResumeEvent.delete({ where: { id: existing.id } });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

async function loadEventDto(eventId: string) {
  const event = await prisma.tailoredResumeEvent.findUnique({
    where: { id: eventId },
    select: resumeEventDtoSelect,
  });
  return event ? toResumeEventDto(event) : null;
}

resumeEventsRouter.post("/resume-events/:id/interviews", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const input = interviewRoundSchema.parse(req.body);
    const event = await prisma.tailoredResumeEvent.findFirst({
      where: { id, userId: req.user!.id },
      select: { id: true, status: true },
    });
    if (!event) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }

    await prisma.interviewRound.create({
      data: {
        eventId: event.id,
        roundType: input.roundType,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        outcome: input.outcome,
        notes: input.notes ?? null,
      },
    });

    // Auto-bump the pipeline status forward (never backward, never out of a terminal state).
    const bumpTo = ROUND_TYPE_STATUS[input.roundType];
    if (bumpTo && !TERMINAL_STATUSES.includes(event.status) && statusRank(bumpTo) > statusRank(event.status)) {
      await prisma.tailoredResumeEvent.update({
        where: { id: event.id },
        data: { status: bumpTo, statusUpdatedAt: new Date() },
      });
    }

    res.status(201).json({ event: await loadEventDto(event.id) });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.patch("/resume-events/:id/interviews/:roundId", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const roundId = String(req.params.roundId || "");
    const input = updateInterviewRoundSchema.parse(req.body);
    const round = await prisma.interviewRound.findFirst({
      where: { id: roundId, eventId: id, event: { userId: req.user!.id } },
      select: { id: true },
    });
    if (!round) {
      res.status(404).json({ error: "Interview round not found." });
      return;
    }

    const data: Prisma.InterviewRoundUpdateInput = {};
    if (input.roundType !== undefined) data.roundType = input.roundType;
    if (input.scheduledAt !== undefined) data.scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (input.outcome !== undefined) data.outcome = input.outcome;
    if (input.notes !== undefined) data.notes = input.notes;

    await prisma.interviewRound.update({ where: { id: round.id }, data });
    res.json({ event: await loadEventDto(id) });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.delete("/resume-events/:id/interviews/:roundId", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const roundId = String(req.params.roundId || "");
    const round = await prisma.interviewRound.findFirst({
      where: { id: roundId, eventId: id, event: { userId: req.user!.id } },
      select: { id: true },
    });
    if (!round) {
      res.status(404).json({ error: "Interview round not found." });
      return;
    }

    await prisma.interviewRound.delete({ where: { id: round.id } });
    res.json({ event: await loadEventDto(id) });
  } catch (error) {
    next(error);
  }
});
