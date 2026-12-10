import { Router } from "express";
import { Prisma } from "@prisma/client";
import {
  APPLIED_APPLICATION_STATUSES,
  applicationSubmittedSchema,
  createApplicationEventSchema,
  isAppliedStatus,
  manualResumeEventSchema,
  resumeDownloadEventSchema,
  resumeEventQuerySchema,
  updateApplicationSchema,
  updateApplicationEventSchema,
  normalizeCompanyMatchKey,
  type ApplicationStatus,
  type ResumeFilePayload,
} from "@rorex/shared";
import { nanoid } from "nanoid";
import { prisma } from "../db.js";
import { requireAuth, requireExtensionAuth } from "../auth/middleware.js";
import { buildResumeDocx } from "../utils/docxWriter.js";
import { syncBoardItemToApplicationStatus } from "../utils/progressBoard.js";
import { resumeEventDetailSelect, resumeEventDtoSelect, toResumeEventDto } from "../utils/resumeEvent.js";
import {
  createApplicationEvent,
  deleteApplicationEvent,
  toApplicationEventDto,
  updateApplicationEvent,
} from "../services/applicationEvents.js";
import {
  buildWhereWithSearchIds,
  splitSearchTerms,
  type ResumeEventSearchIds,
} from "../utils/resumeEventSearch.js";
import {
  canonicalResumeFilename,
  contentDispositionAttachment,
  DOCX_MIME,
  PDF_MIME,
  sniffResumeExtension,
} from "../utils/resumeFilename.js";
import { resolveProfileScope, resolveWritableProfileId, visibleOwnerWhere } from "../utils/profileScope.js";
import { pushApplicationEventToGoogle, removeApplicationEventFromGoogle } from "../services/googleCalendar.js";

const MAX_RESUME_FILE_BYTES = 6 * 1024 * 1024;
const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;

async function findSearchIds(
  userIds: string[],
  terms: Prisma.TailoredResumeEventWhereInput[],
): Promise<string[]> {
  if (!terms.length) return [];
  const rows = await prisma.tailoredResumeEvent.findMany({
    where: { userId: { in: userIds }, AND: terms },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

function textTermWhere(
  term: string,
  fields: Array<
    | "companyName"
    | "jobTitle"
    | "jobDescription"
    | "recruiterPhone"
    | "recruiterName"
    | "recruiterEmail"
    | "resumeFilename"
    | "extractedCompanyName"
    | "extractedJobTitle"
    | "notes"
    | "jobUrl"
  >,
): Prisma.TailoredResumeEventWhereInput {
  const or = fields.map((field) => ({
    [field]: { contains: term, mode: "insensitive" as const },
  })) as Prisma.TailoredResumeEventWhereInput[];
  return {
    OR: or,
  };
}

function generalTermWhere(term: string): Prisma.TailoredResumeEventWhereInput {
  const textWhere = textTermWhere(term, [
    "companyName", "jobTitle", "jobDescription", "recruiterPhone",
    "recruiterName", "recruiterEmail", "resumeFilename",
    "extractedCompanyName", "extractedJobTitle", "notes", "jobUrl",
  ]);
  return {
    OR: [
      ...((textWhere.OR as Prisma.TailoredResumeEventWhereInput[] | undefined) ?? []),
      { keywords: { has: term } },
    ],
  };
}

async function resolveResumeEventSearchIds(
  userIds: string[],
  query: ReturnType<typeof resumeEventQuerySchema.parse>,
): Promise<ResumeEventSearchIds> {
  const qTerms = splitSearchTerms(query.q);
  const companyTerms = splitSearchTerms(query.company);
  const titleTerms = splitSearchTerms(query.title);
  const jobUrlTerms = splitSearchTerms(query.jobUrl);
  const keywordTerms = splitSearchTerms(query.keyword);

  const [q, company, title, jobUrl, keyword] = await Promise.all([
    qTerms.length
      ? findSearchIds(
          userIds,
          qTerms.map(generalTermWhere),
        )
      : null,
    companyTerms.length
      ? findSearchIds(userIds, companyTerms.map((term) => textTermWhere(term, ["companyName", "extractedCompanyName"])))
      : null,
    titleTerms.length
      ? findSearchIds(userIds, titleTerms.map((term) => textTermWhere(term, ["jobTitle", "extractedJobTitle"])))
      : null,
    jobUrlTerms.length
      ? findSearchIds(userIds, jobUrlTerms.map((term) => textTermWhere(term, ["jobUrl"])))
      : null,
    keywordTerms.length
      ? findSearchIds(
          userIds,
          keywordTerms.map((term) => ({ keywords: { has: term } })),
        )
      : null,
  ]);

  return { q, company, title, jobUrl, keyword };
}

function prefersCompanyLabel(candidate: string, current: string) {
  const candidateHasCase = candidate !== candidate.toLocaleLowerCase();
  const currentHasCase = current !== current.toLocaleLowerCase();
  return candidateHasCase && !currentHasCase;
}

function uniqueAppliedCompanyNames(
  events: Array<{ companyName: string; extractedCompanyName: string }>,
) {
  const seen = new Map<string, string>();
  for (const event of events) {
    const name = (event.companyName || event.extractedCompanyName || "").trim();
    const key = name.toLocaleLowerCase();
    if (!name) continue;
    const current = seen.get(key);
    if (!current || prefersCompanyLabel(name, current)) seen.set(key, name);
  }
  return [...seen.values()].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }));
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

function decodeResumeFile(file: ResumeFilePayload | undefined, fallbackFilename: string) {
  if (!file) return null;

  const bytes = Buffer.from(file.base64, "base64");
  if (!bytes.length) throw Object.assign(new Error("Resume file is empty."), { status: 400 });
  if (bytes.length > MAX_RESUME_FILE_BYTES) {
    throw Object.assign(new Error("Resume file must be 6 MB or smaller."), { status: 400 });
  }

  const sniffed = sniffResumeExtension(bytes);
  return {
    bytes,
    filename: file.filename || fallbackFilename,
    mimeType: sniffed === "pdf" ? PDF_MIME : sniffed === "docx" ? DOCX_MIME : (file.mimeType || DOCX_MIME),
    size: bytes.length,
    storedAt: new Date(),
  };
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

function normalizeJobUrl(raw: string) {
  const s = (raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    u.hash = "";
    const path = (u.pathname || "/").replace(/\/+$/, "") || "/";
    return (u.origin + path + u.search).toLowerCase();
  } catch {
    return s.toLowerCase();
  }
}

function sameCompanyDifferentUrlWhere(
  userId: string,
  companyName: string,
  jobUrl: string,
  rawJobUrl: string,
) {
  const urlExclusions = [{ jobUrl }, { jobUrl: rawJobUrl }].filter(
    (clause) => typeof clause.jobUrl === "string" && clause.jobUrl.trim().length > 0,
  );
  return {
    userId,
    OR: [
      { companyName: { equals: companyName, mode: "insensitive" as const } },
      { extractedCompanyName: { equals: companyName, mode: "insensitive" as const } },
    ],
    ...(urlExclusions.length ? { NOT: { OR: urlExclusions } } : {}),
  };
}

resumeEventsRouter.post("/extension/resume-download", requireExtensionAuth, async (req, res, next) => {
  try {
    const input = resumeDownloadEventSchema.parse(req.body);

    // Require a non-empty, valid job URL so every record is identifiable.
    const rawJobUrl = (input.jobUrl || "").trim();
    if (!rawJobUrl) {
      res.status(400).json({ error: "jobUrl is required." });
      return;
    }
    if (!isValidUrl(rawJobUrl)) {
      res.status(400).json({ error: "jobUrl is not a valid URL." });
      return;
    }
    const jobUrl = normalizeJobUrl(rawJobUrl);

    const userId = req.user!.id;

    // Optional guardrail: when enabled, require explicit user approval in the
    // extension before saving multiple jobs for the same company under
    // different URLs. This keeps history cleaner when applying broadly at one
    // company while still allowing additional roles once the user confirms.
    const companyName = (input.companyName || input.extractedCompanyName || "").trim();
    if (!input.skipCompanyDuplicateCheck && companyName) {
      const existingSameCompanyDifferentUrl = await prisma.tailoredResumeEvent.findFirst({
        where: sameCompanyDifferentUrlWhere(userId, companyName, jobUrl, rawJobUrl),
        select: { id: true, jobUrl: true, jobTitle: true },
        orderBy: { createdAt: "desc" },
      });
      if (existingSameCompanyDifferentUrl) {
        res.status(409).json({
          error: "duplicate_company_different_url",
          companyName,
          jobTitle: input.jobTitle || input.extractedJobTitle || "",
          jobUrl,
          existingJobUrl: existingSameCompanyDifferentUrl.jobUrl,
          existingJobTitle: existingSameCompanyDifferentUrl.jobTitle || "",
        });
        return;
      }
    }

    // If a record already exists for this user + URL, reuse its idempotencyKey
    // so the upsert below updates rather than inserts a duplicate row.
    // This enforces per-user URL uniqueness at the application layer (the DB
    // partial unique index is the backstop for concurrent writes).
    let idempotencyKey = input.idempotencyKey;
    const existingByUrl = await prisma.tailoredResumeEvent.findFirst({
      where: {
        userId,
        OR: [{ jobUrl }, { jobUrl: rawJobUrl }],
      },
      select: { idempotencyKey: true },
      orderBy: { createdAt: "desc" },
    });
    if (existingByUrl) {
      idempotencyKey = existingByUrl.idempotencyKey;
    }

    const existingByKey = await prisma.tailoredResumeEvent.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      select: { id: true },
    });
    const initiallyCreated = !existingByKey;

    const effectiveCompanyName = input.companyName || input.extractedCompanyName;
    const effectiveJobTitle = input.jobTitle || input.extractedJobTitle;
    const resumeFile = decodeResumeFile(input.resumeFile, input.resumeFilename);
    const canonicalFilename = canonicalResumeFilename({
      companyName: effectiveCompanyName,
      jobTitle: effectiveJobTitle,
      mimeType: resumeFile?.mimeType,
      sourceFilenames: [resumeFile?.filename, input.resumeFilename],
    });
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
    // A resume download tracks a tailored role, but it is not an application
    // until the extension confirms submission through application-submitted.
    const statusOnCreate: ApplicationStatus = "TAILORED";
    const safeUpdateData = {
      jobUrl,
      jobDescription: input.jobDescription || undefined,
      companyName: input.companyName || input.extractedCompanyName || undefined,
      jobTitle: input.jobTitle || input.extractedJobTitle || undefined,
      recruiterPhone: input.recruiterPhone || undefined,
      recruiterName: input.recruiterName ?? undefined,
      recruiterEmail: input.recruiterEmail?.trim() || undefined,
      resumeFilename: canonicalFilename,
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
    } satisfies Prisma.TailoredResumeEventUpdateInput;
    const { event, created } = await (async () => {
      try {
        const upserted = await prisma.tailoredResumeEvent.upsert({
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
            appliedAt: null,
            statusUpdatedAt: new Date(),
            resumeFilename: canonicalFilename,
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
          update: safeUpdateData,
          select: resumeEventDtoSelect,
        });
        return { event: upserted, created: initiallyCreated };
      } catch (error) {
        if (!isUniqueJobUrlConflict(error)) throw error;

        // Another exact-URL request can win after our initial lookup but before
        // this insert. Apply this caller's safe payload to that canonical row
        // without changing its lifecycle, idempotency key, or board progress.
        const winner = await prisma.tailoredResumeEvent.findFirst({
          where: { userId, jobUrl },
          select: { id: true },
        });
        if (!winner) throw error;
        const updatedWinner = await prisma.tailoredResumeEvent.update({
          where: { id: winner.id },
          data: safeUpdateData,
          select: resumeEventDtoSelect,
        });
        return { event: updatedWinner, created: false };
      }
    })();
    await syncBoardItemToApplicationStatus(userId, event.id, event.status);

    res.status(created ? 201 : 200).json({ event: toResumeEventDto(event), created });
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
      where: { id, ...visibleOwnerWhere(req.user!) },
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
      where: { id, ...visibleOwnerWhere(req.user!) },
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
      where: { id, ...visibleOwnerWhere(req.user!) },
      select: {
        id: true,
        userId: true,
        companyName: true,
        jobTitle: true,
        extractedCompanyName: true,
        extractedJobTitle: true,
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
      const sniffed = sniffResumeExtension(Buffer.from(event.resumeFile));
      const mimeType = sniffed === "pdf"
        ? PDF_MIME
        : sniffed === "docx"
          ? DOCX_MIME
          : (event.resumeMimeType || DOCX_MIME);
      const filename = canonicalResumeFilename({
        companyName: event.companyName || event.extractedCompanyName,
        jobTitle: event.jobTitle || event.extractedJobTitle,
        mimeType,
        sourceFilenames: [event.resumeFilename],
      });
      const filenameUpdate = filename !== event.resumeFilename ? { resumeFilename: filename } : {};
      const mimeUpdate = mimeType !== event.resumeMimeType ? { resumeMimeType: mimeType } : {};
      if ((filenameUpdate.resumeFilename || mimeUpdate.resumeMimeType) && (!event.userId || event.userId === req.user!.id || req.user!.role === "admin")) {
        await prisma.tailoredResumeEvent.update({
          where: { id: event.id },
          data: { ...filenameUpdate, ...mimeUpdate },
        });
      }
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", contentDispositionAttachment(filename));
      if (event.resumeFileSize) res.setHeader("Content-Length", String(event.resumeFileSize));
      res.send(Buffer.from(event.resumeFile));
      return;
    }

    if (event.resumeJson) {
      const bytes = buildResumeDocx(event.resumeJson);
      const filename = canonicalResumeFilename({
        companyName: event.companyName || event.extractedCompanyName,
        jobTitle: event.jobTitle || event.extractedJobTitle,
        mimeType: DOCX_MIME,
        sourceFilenames: [event.resumeFilename],
      });
      if (filename !== event.resumeFilename && (!event.userId || event.userId === req.user!.id || req.user!.role === "admin")) {
        await prisma.tailoredResumeEvent.update({
          where: { id: event.id },
          data: { resumeFilename: filename },
        });
      }
      res.setHeader("Content-Type", DOCX_MIME);
      res.setHeader("Content-Disposition", contentDispositionAttachment(filename));
      res.setHeader("Content-Length", String(bytes.length));
      res.send(Buffer.from(bytes));
      return;
    }

    res.status(404).json({ error: "Resume file not stored for this event." });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.get("/resume-events", requireAuth, async (req, res, next) => {
  try {
    const query = resumeEventQuerySchema.parse(req.query);
    const scope = await resolveProfileScope(query.profileIds, req.user!);
    const searchIds = await resolveResumeEventSearchIds(scope.ids, query);
    const where = buildWhereWithSearchIds(scope.ids, query, searchIds);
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

resumeEventsRouter.get("/resume-events/urls", requireAuth, async (req, res, next) => {
  try {
    const query = resumeEventQuerySchema.parse(req.query);
    const scope = await resolveProfileScope(query.profileIds, req.user!);
    const searchIds = await resolveResumeEventSearchIds(scope.ids, query);
    const where = buildWhereWithSearchIds(scope.ids, query, searchIds);
    const events = await prisma.tailoredResumeEvent.findMany({
      where: { AND: [where, { jobUrl: { not: "" } }] },
      orderBy: orderBy(query.sort),
      select: { jobUrl: true },
    });
    const urls = Array.from(new Set(events.map((event) => event.jobUrl.trim()).filter(Boolean)));

    res.json({ urls, total: urls.length });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.get("/resume-events/applied-companies", requireAuth, async (req, res, next) => {
  try {
    const query = resumeEventQuerySchema.parse(req.query);
    const scope = await resolveProfileScope(query.profileIds, req.user!);
    const appliedStatus = query.status && isAppliedStatus(query.status) ? query.status : undefined;
    const appliedQuery = { ...query, status: appliedStatus };
    const searchIds = await resolveResumeEventSearchIds(scope.ids, appliedQuery);
    const where = buildWhereWithSearchIds(scope.ids, appliedQuery, searchIds);
    const events = await prisma.tailoredResumeEvent.findMany({
      where: {
        AND: [
          where,
          appliedStatus
            ? { status: appliedStatus }
            : { status: { in: [...APPLIED_APPLICATION_STATUSES] } },
        ],
      },
      select: { companyName: true, extractedCompanyName: true },
    });

    const companies = uniqueAppliedCompanyNames(events);
    res.json({ companies, total: companies.length });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.post("/resume-events", requireAuth, async (req, res, next) => {
  try {
    const input = manualResumeEventSchema.parse(req.body);
    const ownerId = await resolveWritableProfileId(req.user!, input.profileId);
    const status = input.status || "APPLIED";
    const appliedAt = isAppliedStatus(status)
      ? input.appliedAt
        ? new Date(input.appliedAt)
        : new Date()
      : null;
    const fallbackFilename = input.resumeFilename?.trim() || "resume.docx";
    const resumeFile = decodeResumeFile(input.resumeFile, fallbackFilename);
    const canonicalFilename = canonicalResumeFilename({
      companyName: input.companyName,
      jobTitle: input.jobTitle,
      mimeType: resumeFile?.mimeType,
      sourceFilenames: [resumeFile?.filename, input.resumeFilename],
    });
    const event = await prisma.$transaction(async (tx) => {
      const created = await tx.tailoredResumeEvent.create({
        data: {
          userId: ownerId,
          jobUrl: input.jobUrl || "",
          jobDescription: input.jobDescription || "",
          companyName: input.companyName,
          jobTitle: input.jobTitle,
          recruiterPhone: input.recruiterPhone || "",
          recruiterName: input.recruiterName?.trim() || null,
          recruiterEmail: input.recruiterEmail?.trim() || null,
          status,
          appliedAt,
          statusUpdatedAt: new Date(),
          notes: input.notes ?? null,
          resumeFilename: canonicalFilename,
          ...(resumeFile ? {
            resumeFile: resumeFile.bytes,
            resumeMimeType: resumeFile.mimeType,
            resumeFileSize: resumeFile.size,
            resumeStoredAt: resumeFile.storedAt,
          } : {}),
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
      await syncBoardItemToApplicationStatus(ownerId, created.id, created.status, tx);
      return created;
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
      where: { id, ...visibleOwnerWhere(req.user!) },
      select: resumeEventDetailSelect,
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

resumeEventsRouter.get("/extension/company-lookup", requireExtensionAuth, async (req, res, next) => {
  try {
    const companyName = String(req.query.companyName || "").trim();
    if (!companyName) {
      res.status(400).json({ error: "companyName is required." });
      return;
    }
    const userId = req.user!.id;

    // Match on a normalized key (lowercase, punctuation/whitespace stripped) so
    // stored variants like "Google, Inc." resolve for a "google inc" lookup.
    // The comparison is a substring match, so "Meta" also surfaces "Metabase".
    // If the name has no alphanumeric content there is nothing to match on.
    const matchKey = normalizeCompanyMatchKey(companyName);
    if (!matchKey) {
      res.json({ found: false, companyName, jobs: [] });
      return;
    }
    // matchKey is stripped to [a-z0-9], so it cannot contain LIKE wildcards.
    const matchPattern = `%${matchKey}%`;

    const events = await prisma.$queryRaw<
      Array<{
        companyName: string;
        jobTitle: string;
        jobUrl: string;
        status: ApplicationStatus;
        appliedAt: Date | null;
      }>
    >`
      SELECT "companyName", "jobTitle", "jobUrl", "status", "appliedAt"
      FROM "TailoredResumeEvent"
      WHERE "userId" = ${userId}
        AND (
          regexp_replace(lower(coalesce("companyName", '')), '[^a-z0-9]+', '', 'g') LIKE ${matchPattern}
          OR regexp_replace(lower(coalesce("extractedCompanyName", '')), '[^a-z0-9]+', '', 'g') LIKE ${matchPattern}
        )
      ORDER BY "updatedAt" DESC
      LIMIT 50
    `;
    if (!events.length) {
      res.json({ found: false, companyName, jobs: [] });
      return;
    }

    // A substring search can span several companies. Keep the jobs from the 5
    // most-recently-updated distinct companies at most, grouping by normalized
    // name so "Google" and "Google, Inc." count as one company.
    const MAX_COMPANIES = 5;
    const companyKeys = new Set<string>();
    const jobs = events
      .filter((event) => {
        const key = normalizeCompanyMatchKey(event.companyName) || event.companyName.toLowerCase();
        if (companyKeys.has(key)) return true;
        if (companyKeys.size >= MAX_COMPANIES) return false;
        companyKeys.add(key);
        return true;
      })
      .map((event) => ({
        companyName: event.companyName,
        jobTitle: event.jobTitle,
        jobUrl: event.jobUrl,
        status: event.status,
        appliedAt: event.appliedAt?.toISOString() ?? null,
      }));

    const resolvedName = jobs[0]!.companyName || companyName;
    const anyApplied = jobs.some((job) => isAppliedStatus(job.status));
    res.json({ found: true, companyName: resolvedName, companyCount: companyKeys.size, anyApplied, jobs });
  } catch (error) {
    next(error);
  }
});

// Substring company search used by the extension's "check company" shortcut.
// One request returns every distinct company whose name contains `q`, each with
// its jobs, so the extension can render a pick-from list. See
// autobid/docs/rorex-company-search.md for the client contract.
resumeEventsRouter.get("/extension/company-search", requireExtensionAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();
    // Ignore very short queries to avoid returning the user's whole history.
    if (q.length < 2) {
      res.json([]);
      return;
    }
    const userId = req.user!.id;

    const events = await prisma.tailoredResumeEvent.findMany({
      where: {
        userId,
        OR: [
          { companyName: { contains: q, mode: "insensitive" } },
          { extractedCompanyName: { contains: q, mode: "insensitive" } },
        ],
      },
      select: {
        companyName: true,
        extractedCompanyName: true,
        jobTitle: true,
        status: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });

    // Group jobs by the company name that actually matched the query (prefer the
    // primary companyName, fall back to the extracted one), deduping companies
    // case-insensitively and jobs by title+status.
    const lowerQ = q.toLowerCase();
    const matches = (name: string) => name.toLowerCase().includes(lowerQ);
    type Company = { companyName: string; jobKeys: Set<string>; jobs: Array<{ jobTitle: string; status: ApplicationStatus }> };
    const byKey = new Map<string, Company>();

    for (const event of events) {
      const primary = (event.companyName || "").trim();
      const extracted = (event.extractedCompanyName || "").trim();
      const name = primary && matches(primary) ? primary : extracted && matches(extracted) ? extracted : primary || extracted;
      if (!name) continue;

      const key = name.toLowerCase();
      let company = byKey.get(key);
      if (!company) {
        company = { companyName: name, jobKeys: new Set(), jobs: [] };
        byKey.set(key, company);
      }

      const jobTitle = (event.jobTitle || "").trim();
      const jobKey = `${jobTitle.toLowerCase()}|${event.status}`;
      if (jobTitle && !company.jobKeys.has(jobKey)) {
        company.jobKeys.add(jobKey);
        company.jobs.push({ jobTitle, status: event.status });
      }
    }

    // Exact match first, then prefix match, then alphabetical. Cap at 25.
    const rank = (name: string) => {
      const lower = name.toLowerCase();
      if (lower === lowerQ) return 0;
      if (lower.startsWith(lowerQ)) return 1;
      return 2;
    };
    const companies = Array.from(byKey.values())
      .sort((a, b) => rank(a.companyName) - rank(b.companyName) || a.companyName.localeCompare(b.companyName))
      .slice(0, 25)
      .map((company) => ({ companyName: company.companyName, jobs: company.jobs }));

    res.json(companies);
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.post("/extension/application-submitted", requireExtensionAuth, async (req, res, next) => {
  try {
    const input = applicationSubmittedSchema.parse(req.body);
    const userId = req.user!.id;
    const matchSelect = { id: true, status: true } as const;

    const rawJobUrl = (input.jobUrl || "").trim();
    const jobUrl = rawJobUrl && isValidUrl(rawJobUrl) ? normalizeJobUrl(rawJobUrl) : "";
    const jobUrlCandidates = Array.from(new Set([jobUrl, rawJobUrl].filter(Boolean)));
    const companyName = (input.companyName || "").trim();

    let event: { id: string; status: ApplicationStatus } | null = null;
    if (input.idempotencyKey) {
      event = await prisma.tailoredResumeEvent.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
        select: matchSelect,
      });
    }
    if (!event && rawJobUrl) {
      event = await prisma.tailoredResumeEvent.findFirst({
        where: {
          userId,
          OR: jobUrlCandidates.map((candidate) => ({ jobUrl: candidate })),
        },
        orderBy: { createdAt: "desc" },
        select: matchSelect,
      });
    }
    if (!event && !rawJobUrl && companyName && input.jobTitle) {
      event = await prisma.tailoredResumeEvent.findFirst({
        where: {
          userId,
          OR: [
            { companyName: { equals: companyName, mode: "insensitive" } },
            { extractedCompanyName: { equals: companyName, mode: "insensitive" } },
          ],
          jobTitle: { equals: input.jobTitle, mode: "insensitive" },
        },
        // The enum is ordered with TAILORED first, so submit the most recent
        // unsubmitted match before considering historical applications.
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        select: matchSelect,
      });
    }

    if (!event) {
      // 2xx on purpose: a missing match must not keep the extension retry queue looping.
      if (companyName && rawJobUrl) {
        const existingSameCompanyDifferentUrl = await prisma.tailoredResumeEvent.findFirst({
          where: sameCompanyDifferentUrlWhere(userId, companyName, jobUrl, rawJobUrl),
          select: { jobUrl: true, jobTitle: true },
          orderBy: { createdAt: "desc" },
        });
        if (existingSameCompanyDifferentUrl) {
          res.status(200).json({
            matched: false,
            updated: false,
            needsApproval: true,
            companyName,
            jobTitle: input.jobTitle || "",
            jobUrl: rawJobUrl,
            existingJobUrl: existingSameCompanyDifferentUrl.jobUrl,
            existingJobTitle: existingSameCompanyDifferentUrl.jobTitle || "",
          });
          return;
        }
      }
      res.status(200).json({ matched: false, updated: false });
      return;
    }

    // Submission is idempotent once the role is APPLIED or later. In
    // particular, retries must not replace the original appliedAt timestamp.
    if (isAppliedStatus(event.status)) {
      await syncBoardItemToApplicationStatus(userId, event.id, event.status);
      res.status(200).json({ matched: true, updated: false, eventId: event.id, status: event.status });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const transition = await tx.tailoredResumeEvent.updateMany({
        where: { id: event.id, userId, status: "TAILORED" },
        data: {
          status: "APPLIED",
          appliedAt: input.appliedAt ? new Date(input.appliedAt) : new Date(),
          statusUpdatedAt: new Date(),
        },
      });
      const current = await tx.tailoredResumeEvent.findUnique({
        where: { id: event.id },
        select: matchSelect,
      });
      if (!current) return null;
      await syncBoardItemToApplicationStatus(userId, event.id, current.status, tx);
      return { event: current, updated: transition.count === 1 };
    });
    if (!result) {
      res.status(200).json({ matched: false, updated: false });
      return;
    }
    res.status(200).json({
      matched: true,
      updated: result.updated,
      eventId: result.event.id,
      status: result.event.status,
    });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.post("/extension/application-removed", requireExtensionAuth, async (req, res, next) => {
  try {
    const eventId = String(req.body?.eventId ?? "").trim();
    const idempotencyKey = String(req.body?.idempotencyKey ?? "").trim();
    if (!eventId && !idempotencyKey) {
      res.status(400).json({ error: "eventId or idempotencyKey is required." });
      return;
    }
    const userId = req.user!.id;
    const select = { id: true, sourceEvent: true, idempotencyKey: true } as const;
    let event: { id: string; sourceEvent: string; idempotencyKey: string | null } | null = null;
    if (eventId) {
      event = await prisma.tailoredResumeEvent.findFirst({
        where: { id: eventId, userId },
        select,
      });
    }
    if (!event && idempotencyKey) {
      event = await prisma.tailoredResumeEvent.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        select,
      });
    }
    if (!event) {
      res.status(200).json({ deleted: false, reason: "not-found" });
      return;
    }
    const owned = event.sourceEvent === "cgg_autobid_submitted"
      || String(event.idempotencyKey || "").startsWith("cgg:");
    if (!owned) {
      res.status(200).json({ deleted: false, reason: "not-extension", eventId: event.id });
      return;
    }
    await prisma.tailoredResumeEvent.delete({ where: { id: event.id } });
    res.status(200).json({ deleted: true, eventId: event.id });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.patch("/resume-events/:id", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const input = updateApplicationSchema.parse(req.body);
    const existing = await prisma.tailoredResumeEvent.findFirst({
      where: { id, ...visibleOwnerWhere(req.user!) },
      select: {
        id: true,
        userId: true,
        status: true,
        appliedAt: true,
        companyName: true,
        jobTitle: true,
        resumeFilename: true,
        resumeMimeType: true,
      },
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
    const nextStatus = input.status ?? existing.status;
    if (input.status !== undefined && input.status !== existing.status) {
      data.status = input.status;
      data.statusUpdatedAt = new Date();
    }
    if (!isAppliedStatus(nextStatus)) {
      data.appliedAt = null;
    } else if (input.appliedAt) {
      data.appliedAt = new Date(input.appliedAt);
    } else if (!existing.appliedAt) {
      data.appliedAt = new Date();
    }
    if (input.notes !== undefined) data.notes = input.notes;
    if (input.recruiterName !== undefined) data.recruiterName = input.recruiterName;
    if (input.recruiterEmail !== undefined) data.recruiterEmail = input.recruiterEmail;
    if (input.recruiterPhone !== undefined) data.recruiterPhone = input.recruiterPhone;
    const resumeFile = decodeResumeFile(
      input.resumeFile,
      input.resumeFilename || existing.resumeFilename || "resume.docx",
    );
    if (resumeFile) {
      data.resumeFilename = canonicalResumeFilename({
        companyName: input.companyName ?? existing.companyName,
        jobTitle: input.jobTitle ?? existing.jobTitle,
        mimeType: resumeFile.mimeType,
        sourceFilenames: [resumeFile.filename, input.resumeFilename, existing.resumeFilename],
      });
      data.resumeFile = resumeFile.bytes;
      data.resumeMimeType = resumeFile.mimeType;
      data.resumeFileSize = resumeFile.size;
      data.resumeStoredAt = resumeFile.storedAt;
    } else if (input.resumeFilename !== undefined) {
      data.resumeFilename = canonicalResumeFilename({
        companyName: input.companyName ?? existing.companyName,
        jobTitle: input.jobTitle ?? existing.jobTitle,
        mimeType: existing.resumeMimeType,
        // Preserve the known existing type when MIME metadata is absent.
        sourceFilenames: [existing.resumeFilename, input.resumeFilename],
      });
    }

    const event = await prisma.$transaction(async (tx) => {
      const updatedEvent = await tx.tailoredResumeEvent.update({
        where: { id: existing.id },
        data,
        select: resumeEventDtoSelect,
      });
      if (input.status !== undefined && input.status !== existing.status) {
        await syncBoardItemToApplicationStatus(existing.userId ?? req.user!.id, existing.id, input.status, tx);
      }
      return updatedEvent;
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
      where: { id, ...visibleOwnerWhere(req.user!) },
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

resumeEventsRouter.post("/resume-events/:id/events", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const input = createApplicationEventSchema.parse(req.body);
    const event = await createApplicationEvent(req.user!, id, input);
    if (!event) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }
    await pushApplicationEventToGoogle(event.id).catch((error) => {
      console.error("Google Calendar sync failed:", error);
    });
    res.status(201).json({ applicationEvent: toApplicationEventDto(event) });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.patch("/resume-events/:id/events/:applicationEventId", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const applicationEventId = String(req.params.applicationEventId || "");
    const input = updateApplicationEventSchema.parse(req.body);
    const event = await updateApplicationEvent(req.user!, id, applicationEventId, input);
    if (!event) {
      res.status(404).json({ error: "Application event not found." });
      return;
    }
    await pushApplicationEventToGoogle(event.id).catch((error) => {
      console.error("Google Calendar sync failed:", error);
    });
    res.json({ applicationEvent: toApplicationEventDto(event) });
  } catch (error) {
    next(error);
  }
});

resumeEventsRouter.delete("/resume-events/:id/events/:applicationEventId", requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const applicationEventId = String(req.params.applicationEventId || "");
    await removeApplicationEventFromGoogle(req.user!, applicationEventId).catch((error) => {
      console.error("Google Calendar sync failed:", error);
    });
    const deleted = await deleteApplicationEvent(req.user!, id, applicationEventId);
    if (!deleted) {
      res.status(404).json({ error: "Application event not found." });
      return;
    }
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
