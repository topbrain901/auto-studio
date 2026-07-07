import { z } from "zod";

export const userRoleSchema = z.enum(["user", "admin"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string().nullable(),
  role: userRoleSchema,
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().trim().min(1).max(120).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const sourceEventSchema = z.enum([
  "tailored_resume_downloaded",
  "tailored_resume_redownloaded",
  "tailored_resume_confirmed",
  "manual_entry",
]);
export type SourceEvent = z.infer<typeof sourceEventSchema>;

export const screenshotMimeSchema = z.enum(["image/jpeg", "image/png"]);
export type ScreenshotMime = z.infer<typeof screenshotMimeSchema>;

export const screenshotPayloadSchema = z.object({
  mimeType: screenshotMimeSchema.default("image/jpeg"),
  base64: z.string().trim().min(1).max(2_500_000),
});
export type ScreenshotPayload = z.infer<typeof screenshotPayloadSchema>;

export const resumeDownloadEventSchema = z.object({
  jobUrl: z.string().url().or(z.string().trim().min(1)).optional().default(""),
  jobDescription: z.string().optional().default(""),
  companyName: z.string().optional().default(""),
  jobTitle: z.string().optional().default(""),
  recruiterPhone: z.string().optional().default(""),
  recruiterName: z.string().trim().max(200).optional(),
  recruiterEmail: z.string().trim().max(320).optional(),
  resumeFilename: z.string().trim().min(1),
  downloadId: z.union([z.number(), z.string()]).optional().nullable(),
  sourceEvent: sourceEventSchema.default("tailored_resume_downloaded"),
  extractedCompanyName: z.string().optional().default(""),
  extractedJobTitle: z.string().optional().default(""),
  keywords: z.array(z.string().trim().min(1)).max(100).optional().default([]),
  fromCache: z.boolean().optional().default(false),
  skippedDownload: z.boolean().optional().default(false),
  idempotencyKey: z.string().trim().min(1),
  occurredAt: z.string().datetime().optional(),
  // When true, the backend will skip the "same company, different URL"
  // duplicate check and always upsert the record. The extension sets this
  // only after the user explicitly approves saving another job for the
  // same company.
  skipCompanyDuplicateCheck: z.boolean().optional().default(false),
  resumeFile: z
    .object({
      filename: z.string().trim().min(1).max(240),
      mimeType: z.string().trim().min(1).max(160).default("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
      base64: z.string().trim().min(1).max(8_500_000),
    })
    .optional(),
  jdScreenshot: z
    .object({
      mimeType: screenshotMimeSchema.default("image/jpeg"),
      base64: z.string().trim().min(1).max(4_500_000),
    })
    .optional(),
  resumeScreenshot: z
    .object({
      mimeType: screenshotMimeSchema.default("image/jpeg"),
      base64: z.string().trim().min(1).max(4_500_000),
    })
    .optional(),
  appliedAt: z.string().datetime().optional(),
  resumeJson: z.record(z.string(), z.unknown()).optional(),
});
export type ResumeDownloadEventInput = z.infer<typeof resumeDownloadEventSchema>;

export const applicationStatusSchema = z.enum([
  "APPLIED",
  "SCREENING",
  "HR_CALL",
  "TECHNICAL",
  "FINAL",
  "OFFER",
  "REJECTED",
  "GHOSTED",
  "WITHDRAWN",
]);
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;
export const APPLICATION_STATUSES = applicationStatusSchema.options;

export const interviewRoundTypeSchema = z.enum(["SCREENING", "HR", "TECHNICAL", "FINAL", "OTHER"]);
export type InterviewRoundType = z.infer<typeof interviewRoundTypeSchema>;
export const INTERVIEW_ROUND_TYPES = interviewRoundTypeSchema.options;

export const interviewOutcomeSchema = z.enum(["PENDING", "PASSED", "FAILED", "CANCELLED"]);
export type InterviewOutcome = z.infer<typeof interviewOutcomeSchema>;
export const INTERVIEW_OUTCOMES = interviewOutcomeSchema.options;

export const applicationSubmittedSchema = z.object({
  idempotencyKey: z.string().trim().min(1).optional(),
  jobUrl: z.string().trim().min(1).optional(),
  companyName: z.string().trim().min(1).optional(),
  jobTitle: z.string().trim().min(1).optional(),
  appliedAt: z.string().datetime().optional(),
});
export type ApplicationSubmittedInput = z.infer<typeof applicationSubmittedSchema>;

export const updateApplicationSchema = z.object({
  jobUrl: z.string().trim().max(2000).optional(),
  jobDescription: z.string().max(100000).optional(),
  companyName: z.string().trim().min(1).max(240).optional(),
  jobTitle: z.string().trim().min(1).max(240).optional(),
  status: applicationStatusSchema.optional(),
  appliedAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(20000).nullable().optional(),
  recruiterName: z.string().trim().max(200).nullable().optional(),
  recruiterEmail: z.string().trim().max(320).nullable().optional(),
  recruiterPhone: z.string().trim().max(64).optional(),
  resumeFilename: z.string().trim().min(1).max(240).optional(),
});
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;

export const manualResumeEventSchema = z.object({
  jobUrl: z.string().trim().max(2000).optional().default(""),
  jobDescription: z.string().max(100000).optional().default(""),
  companyName: z.string().trim().min(1).max(240),
  jobTitle: z.string().trim().min(1).max(240),
  recruiterPhone: z.string().trim().max(64).optional().default(""),
  recruiterName: z.string().trim().max(200).nullable().optional(),
  recruiterEmail: z.string().trim().max(320).nullable().optional(),
  status: applicationStatusSchema.optional().default("APPLIED"),
  appliedAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(20000).nullable().optional(),
  resumeFilename: z.string().trim().min(1).max(240).optional(),
});
export type ManualResumeEventInput = z.infer<typeof manualResumeEventSchema>;

export const interviewRoundSchema = z.object({
  roundType: interviewRoundTypeSchema,
  scheduledAt: z.string().datetime().nullable().optional(),
  outcome: interviewOutcomeSchema.optional().default("PENDING"),
  notes: z.string().max(20000).nullable().optional(),
});
export type InterviewRoundInput = z.infer<typeof interviewRoundSchema>;

export const updateInterviewRoundSchema = z.object({
  roundType: interviewRoundTypeSchema.optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  outcome: interviewOutcomeSchema.optional(),
  notes: z.string().max(20000).nullable().optional(),
});
export type UpdateInterviewRoundInput = z.infer<typeof updateInterviewRoundSchema>;

export type InterviewRoundDto = {
  id: string;
  eventId: string;
  roundType: InterviewRoundType;
  scheduledAt: string | null;
  outcome: InterviewOutcome;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export const resumeEventQuerySchema = z.object({
  q: z.string().optional(),
  company: z.string().optional(),
  title: z.string().optional(),
  keyword: z.string().optional(),
  status: applicationStatusSchema.optional(),
  hasPhone: z.coerce.boolean().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  sort: z.enum(["newest", "oldest", "company", "title"]).optional().default("newest"),
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(100).optional().default(20),
});
export type ResumeEventQuery = z.infer<typeof resumeEventQuerySchema>;

export const companyValidationSchema = z.object({
  // The company name as seen/validated by the extension.
  companyName: z.string().trim().min(1).max(240),
  // The verdict the extension's validation produced.
  isValid: z.boolean(),
  // Optional confidence score in [0, 1] when the validator provides one.
  confidence: z.number().min(0).max(1).optional(),
  // Optional resolved/canonical company domain (e.g. "acme.com").
  domain: z.string().trim().max(255).optional(),
  // Optional job URL that prompted the validation, for context.
  jobUrl: z.string().trim().max(2000).optional(),
  // Which validator/source produced the result (e.g. "extension", "clearbit").
  source: z.string().trim().min(1).max(80).optional().default("extension"),
  // Human-readable reason for the verdict, if any.
  reason: z.string().trim().max(2000).optional(),
  // Arbitrary extra payload from the validator.
  details: z.record(z.string(), z.unknown()).optional(),
  // When the validation happened (defaults to server receipt time).
  validatedAt: z.string().datetime().optional(),
});
export type CompanyValidationInput = z.infer<typeof companyValidationSchema>;

export type CompanyValidationDto = {
  id: string;
  companyName: string;
  isValid: boolean;
  confidence: number | null;
  domain: string | null;
  jobUrl: string | null;
  source: string;
  reason: string | null;
  details: Record<string, unknown> | null;
  validatedAt: string;
  createdAt: string;
  updatedAt: string;
};

// Reduce a company name to a comparison key so lookups match regardless of
// case, surrounding/inner whitespace, and punctuation (e.g. "Google, Inc.",
// "google inc" and "GOOGLE INC" all collapse to "googleinc"). This mirrors the
// SQL normalization (`regexp_replace(lower(...), '[^a-z0-9]+', '', 'g')`) used
// for company search, so the two stay in sync.
export function normalizeCompanyMatchKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export const savedFilterSchema = z.object({
  name: z.string().trim().min(1).max(120),
  filters: resumeEventQuerySchema.partial(),
});
export type SavedFilterInput = z.infer<typeof savedFilterSchema>;

export type ResumeEventDto = {
  id: string;
  jobUrl: string;
  jobDescription: string;
  companyName: string;
  jobTitle: string;
  recruiterPhone: string;
  recruiterName: string | null;
  recruiterEmail: string | null;
  status: ApplicationStatus;
  appliedAt: string | null;
  statusUpdatedAt: string | null;
  notes: string | null;
  interviewRounds: InterviewRoundDto[];
  resumeFilename: string;
  downloadId: string | null;
  sourceEvent: string;
  extractedCompanyName: string;
  extractedJobTitle: string;
  keywords: string[];
  fromCache: boolean;
  skippedDownload: boolean;
  hasResumeFile: boolean;
  resumeFileSize: number | null;
  resumeMimeType: string | null;
  resumeStoredAt: string | null;
  hasJdScreenshot: boolean;
  jdScreenshotSize: number | null;
  jdScreenshotMime: string | null;
  hasResumeScreenshot: boolean;
  resumeScreenshotSize: number | null;
  resumeScreenshotMime: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DashboardStatsDto = {
  totalEvents: number;
  eventsToday: number;
  eventsThisWeek: number;
  eventsThisMonth: number;
  avgPerDay: number;
  withRecruiterPhone: number;
  statusCounts: Record<ApplicationStatus, number>;
  topCompanies: Array<{ companyName: string; count: number }>;
  topTitles: Array<{ jobTitle: string; count: number }>;
  dailyActivity: Array<{ day: string; count: number }>;
  weeklyActivity: Array<{ week: string; count: number }>;
  recentEvents: ResumeEventDto[];
};
