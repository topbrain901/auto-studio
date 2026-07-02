import { Router } from "express";
import { Prisma } from "@prisma/client";
import { companyValidationSchema, type CompanyValidationDto } from "@rorex/shared";
import { prisma } from "../db.js";
import { requireExtensionAuth } from "../auth/middleware.js";

const validationSelect = {
  id: true,
  companyName: true,
  isValid: true,
  confidence: true,
  domain: true,
  jobUrl: true,
  source: true,
  reason: true,
  details: true,
  validatedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CompanyValidationSelect;

type ValidationRow = Prisma.CompanyValidationGetPayload<{ select: typeof validationSelect }>;

function normalizeCompanyName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function toDto(row: ValidationRow): CompanyValidationDto {
  return {
    id: row.id,
    companyName: row.companyName,
    isValid: row.isValid,
    confidence: row.confidence ?? null,
    domain: row.domain ?? null,
    jobUrl: row.jobUrl ?? null,
    source: row.source,
    reason: row.reason ?? null,
    details: (row.details as Record<string, unknown> | null) ?? null,
    validatedAt: row.validatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const companyValidationRouter = Router();

companyValidationRouter.use(requireExtensionAuth);

// Receive a company-validation result produced by the Chrome extension and
// persist it. Re-validating the same company (per user) updates the stored
// record rather than creating a duplicate.
companyValidationRouter.post("/", async (req, res, next) => {
  try {
    const input = companyValidationSchema.parse(req.body);
    const userId = req.user!.id;
    const normalizedName = normalizeCompanyName(input.companyName);
    const validatedAt = input.validatedAt ? new Date(input.validatedAt) : new Date();
    const details = input.details ? (input.details as Prisma.InputJsonValue) : undefined;

    const existing = await prisma.companyValidation.findUnique({
      where: { userId_normalizedName: { userId, normalizedName } },
      select: { id: true },
    });

    const record = await prisma.companyValidation.upsert({
      where: { userId_normalizedName: { userId, normalizedName } },
      create: {
        userId,
        companyName: input.companyName,
        normalizedName,
        isValid: input.isValid,
        confidence: input.confidence ?? null,
        domain: input.domain ?? null,
        jobUrl: input.jobUrl ?? null,
        source: input.source,
        reason: input.reason ?? null,
        details,
        validatedAt,
      },
      update: {
        companyName: input.companyName,
        isValid: input.isValid,
        confidence: input.confidence ?? null,
        domain: input.domain ?? null,
        jobUrl: input.jobUrl ?? null,
        source: input.source,
        reason: input.reason ?? null,
        details,
        validatedAt,
      },
      select: validationSelect,
    });

    res.status(existing ? 200 : 201).json({ validation: toDto(record), created: !existing });
  } catch (error) {
    next(error);
  }
});

// Look up a previously stored validation for a company, or list recent ones.
companyValidationRouter.get("/", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const companyName = String(req.query.companyName || "").trim();

    if (companyName) {
      const record = await prisma.companyValidation.findUnique({
        where: {
          userId_normalizedName: { userId, normalizedName: normalizeCompanyName(companyName) },
        },
        select: validationSelect,
      });
      if (!record) {
        res.json({ found: false, companyName, validation: null });
        return;
      }
      res.json({ found: true, companyName: record.companyName, validation: toDto(record) });
      return;
    }

    const records = await prisma.companyValidation.findMany({
      where: { userId },
      orderBy: { validatedAt: "desc" },
      take: 50,
      select: validationSelect,
    });
    res.json({ validations: records.map(toDto) });
  } catch (error) {
    next(error);
  }
});
