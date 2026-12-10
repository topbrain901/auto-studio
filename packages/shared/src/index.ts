import { z } from "zod";

export const userRoleSchema = z.enum(["user", "admin"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string().nullable(),
  interviewPrompt: z.string(),
  role: userRoleSchema,
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const profileSummarySchema = authUserSchema.pick({
  id: true,
  email: true,
  displayName: true,
  interviewPrompt: true,
  role: true,
});

export const updateInterviewPromptSchema = z.object({
  interviewPrompt: z.string().max(20_000),
  profileId: z.string().trim().min(1).optional(),
});
export type UpdateInterviewPromptInput = z.infer<typeof updateInterviewPromptSchema>;

export function formatInterviewPack(jobDescription: string, resume: string, interviewPrompt: string) {
  const lines = [
    "This is JD:",
    "```",
    jobDescription.trim(),
    "```",
    "This is Resume:",
    "```",
    resume.trim(),
    "```",
  ];
  const prompt = interviewPrompt.trim();
  if (prompt) lines.push(prompt);
  return `${lines.join("\n")}\n`;
}
export type ProfileSummary = z.infer<typeof profileSummarySchema>;

export const profileSelectionQuerySchema = z.object({
  profileIds: z.string().trim().optional(),
});
export type ProfileSelectionQuery = z.infer<typeof profileSelectionQuerySchema>;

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
  "jerry_tailored_resume",
  "cgg_autobid_submitted",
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

export const resumeFilePayloadSchema = z.object({
  filename: z.string().trim().min(1).max(240),
  mimeType: z.string().trim().min(1).max(160).default("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
  base64: z.string().trim().min(1).max(8_500_000),
});
export type ResumeFilePayload = z.infer<typeof resumeFilePayloadSchema>;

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
  resumeFile: resumeFilePayloadSchema.optional(),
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
  "TAILORED",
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
export const APPLICATION_STATUS_RANK = Object.freeze(
  Object.fromEntries(
    APPLICATION_STATUSES.map((status, rank) => [status, rank]),
  ) as Record<ApplicationStatus, number>,
);

export function isAppliedStatus(status: ApplicationStatus): boolean {
  return APPLICATION_STATUS_RANK[status] >= APPLICATION_STATUS_RANK.APPLIED;
}

export const APPLIED_APPLICATION_STATUSES = APPLICATION_STATUSES.filter(isAppliedStatus);

export const progressStageSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: applicationStatusSchema.nullable(),
  position: z.number().int(),
  isSystem: z.boolean(),
});
export type ProgressStageDto = z.infer<typeof progressStageSchema>;

export const interviewRoundTypeSchema = z.enum(["SCREENING", "HR", "TECHNICAL", "FINAL", "OTHER"]);
export type InterviewRoundType = z.infer<typeof interviewRoundTypeSchema>;
export const INTERVIEW_ROUND_TYPES = interviewRoundTypeSchema.options;

export const interviewOutcomeSchema = z.enum(["PENDING", "PASSED", "FAILED", "CANCELLED"]);
export type InterviewOutcome = z.infer<typeof interviewOutcomeSchema>;
export const INTERVIEW_OUTCOMES = interviewOutcomeSchema.options;

export const applicationEventSchema = z.object({
  id: z.string(),
  applicationId: z.string(),
  title: z.string(),
  roundType: interviewRoundTypeSchema,
  outcome: interviewOutcomeSchema,
  startAt: z.string().datetime(),
  endAt: z.string().datetime().nullable(),
  isAllDay: z.boolean(),
  timeZone: z.string(),
  location: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ApplicationEventDto = z.infer<typeof applicationEventSchema>;

export const progressBoardEventSchema = z.object({
  id: z.string(),
  companyName: z.string(),
  jobTitle: z.string(),
  status: applicationStatusSchema,
  resumeFilename: z.string(),
  jobUrl: z.string(),
  appliedAt: z.string().datetime().nullable(),
  statusUpdatedAt: z.string().datetime().nullable(),
  owner: profileSummarySchema,
});
export type ProgressBoardEventDto = z.infer<typeof progressBoardEventSchema>;

export const progressBoardItemSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  stageId: z.string(),
  position: z.number().int(),
  event: progressBoardEventSchema,
  events: z.array(applicationEventSchema),
});
export type ProgressBoardItemDto = z.infer<typeof progressBoardItemSchema>;

export const progressBoardResponseSchema = z.object({
  stages: z.array(progressStageSchema),
  items: z.array(progressBoardItemSchema),
  readOnly: z.boolean(),
  boardMode: z.enum(["profile", "status"]),
  pagination: z.record(z.string(), z.object({
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  })),
});
export type ProgressBoardResponse = z.infer<typeof progressBoardResponseSchema>;

export const progressBoardCandidateSchema = progressBoardEventSchema.pick({
  id: true,
  companyName: true,
  jobTitle: true,
  status: true,
  resumeFilename: true,
}).extend({
  owner: profileSummarySchema.optional(),
});
export type ProgressBoardCandidateDto = z.infer<typeof progressBoardCandidateSchema>;

export const progressBoardCandidatesResponseSchema = z.object({
  events: z.array(progressBoardCandidateSchema),
});
export type ProgressBoardCandidatesResponse = z.infer<typeof progressBoardCandidatesResponseSchema>;

const queryBooleanSchema = z.preprocess((value) => {
  if (value === "true") return true;
  if (value === "false" || value === "" || value == null) return false;
  return value;
}, z.boolean());

export const progressBoardQuerySchema = z.object({
  stageId: z.string().trim().min(1).optional(),
  q: z.string().trim().max(240).optional().default(""),
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(50).optional().default(8),
  profileIds: z.string().trim().optional(),
});
export type ProgressBoardQuery = z.infer<typeof progressBoardQuerySchema>;

export const progressBoardCandidatesQuerySchema = z.object({
  q: z.string().trim().max(240).optional().default(""),
  includeAdded: queryBooleanSchema.optional().default(false),
  profileIds: z.string().trim().optional(),
});
export type ProgressBoardCandidatesQuery = z.infer<typeof progressBoardCandidatesQuerySchema>;

export const createProgressBoardItemSchema = z.object({
  eventId: z.string().trim().min(1),
});
export type CreateProgressBoardItemInput = z.infer<typeof createProgressBoardItemSchema>;

export const moveProgressBoardItemSchema = z.object({
  stageId: z.string().trim().min(1),
  position: z.number().int().nonnegative().optional(),
});
export type MoveProgressBoardItemInput = z.infer<typeof moveProgressBoardItemSchema>;

export const createProgressStageSchema = z.object({
  name: z.string().trim().min(1).max(120),
  afterStageId: z.string().trim().min(1).optional(),
});
export type CreateProgressStageInput = z.infer<typeof createProgressStageSchema>;

export const updateProgressStageSchema = z.object({
  name: z.string().trim().min(1).max(120),
});
export type UpdateProgressStageInput = z.infer<typeof updateProgressStageSchema>;

const applicationEventFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  roundType: interviewRoundTypeSchema,
  outcome: interviewOutcomeSchema.optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime().nullable().optional(),
  isAllDay: z.boolean().optional(),
  timeZone: z.string().trim().min(1).max(120).optional(),
  location: z.string().trim().max(500).nullable().optional(),
  notes: z.string().max(20_000).nullable().optional(),
});

export const createApplicationEventSchema = applicationEventFieldsSchema.extend({
  outcome: interviewOutcomeSchema.default("PENDING"),
  isAllDay: z.boolean().default(false),
  timeZone: z.string().trim().min(1).max(120).default("UTC"),
}).superRefine((input, context) => {
  if (input.endAt && new Date(input.endAt) < new Date(input.startAt)) {
    context.addIssue({
      code: "custom",
      path: ["endAt"],
      message: "End time must not be before start time.",
    });
  }
});
export type CreateApplicationEventInput = z.infer<typeof createApplicationEventSchema>;

export const updateApplicationEventSchema = applicationEventFieldsSchema.partial().refine(
  (input) => Object.keys(input).length > 0,
  { message: "At least one event field is required." },
);
export type UpdateApplicationEventInput = z.infer<typeof updateApplicationEventSchema>;

export const calendarRangeQuerySchema = z.object({
  start: z.string().datetime(),
  end: z.string().datetime(),
  profileIds: z.string().trim().optional(),
}).refine((input) => new Date(input.end) > new Date(input.start), {
  message: "Calendar range end must be after start.",
  path: ["end"],
});
export type CalendarRangeQuery = z.infer<typeof calendarRangeQuerySchema>;

export const calendarEventSchema = z.object({
  id: z.string(),
  source: z.enum(["rorex", "google"]),
  title: z.string(),
  roundType: interviewRoundTypeSchema,
  outcome: interviewOutcomeSchema,
  startAt: z.string().datetime(),
  endAt: z.string().datetime().nullable(),
  isAllDay: z.boolean(),
  timeZone: z.string(),
  location: z.string().nullable(),
  notes: z.string().nullable(),
  applicationId: z.string().nullable(),
  applicationLabel: z.string(),
  companyName: z.string(),
  jobTitle: z.string(),
  jobDescription: z.string(),
  jobUrl: z.string(),
  color: z.string(),
  textColor: z.string(),
  calendarId: z.string().nullable(),
  calendarName: z.string(),
  htmlLink: z.string().nullable(),
  writable: z.boolean(),
  owner: profileSummarySchema,
});
export type CalendarEventDto = z.infer<typeof calendarEventSchema>;

const calendarEventFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  roundType: interviewRoundTypeSchema,
  outcome: interviewOutcomeSchema.optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime().nullable().optional(),
  isAllDay: z.boolean().optional(),
  timeZone: z.string().trim().min(1).max(120).optional(),
  location: z.string().trim().max(500).nullable().optional(),
  notes: z.string().max(20_000).nullable().optional(),
  applicationId: z.string().trim().min(1),
  targetStageId: z.string().trim().min(1).optional(),
});

export const calendarEventInputSchema = calendarEventFieldsSchema.extend({
  outcome: interviewOutcomeSchema.default("PENDING"),
  isAllDay: z.boolean().default(false),
  timeZone: z.string().trim().min(1).max(120).default("UTC"),
}).superRefine((input, context) => {
  if (input.endAt && new Date(input.endAt) < new Date(input.startAt)) {
    context.addIssue({
      code: "custom",
      path: ["endAt"],
      message: "End time must not be before start time.",
    });
  }
});
export type CalendarEventInput = z.infer<typeof calendarEventInputSchema>;

export const updateCalendarEventSchema = calendarEventFieldsSchema.omit({
  applicationId: true,
  targetStageId: true,
}).partial().refine((input) => Object.keys(input).length > 0, {
  message: "At least one calendar event field is required.",
});
export type UpdateCalendarEventInput = z.infer<typeof updateCalendarEventSchema>;

export const applicationSubmittedSchema = z.object({
  idempotencyKey: z.string().trim().min(1).optional(),
  jobUrl: z.string().trim().min(1).optional(),
  companyName: z.string().trim().min(1).optional(),
  jobTitle: z.string().trim().min(1).optional(),
  appliedAt: z.string().datetime().optional(),
});
export type ApplicationSubmittedInput = z.infer<typeof applicationSubmittedSchema>;

export const scrapedJobSchema = z.object({
  companyName: z.string().trim().max(240).default(""),
  jobTitle: z.string().trim().max(240).default(""),
  jobUrl: z.string().trim().url().max(2000),
  jobDescription: z.string().max(100000).optional().default(""),
  postedTime: z.string().trim().max(100).optional().default(""),
  postedAgeHours: z.number().nonnegative().nullable().optional().default(null),
  jobrightId: z.string().trim().max(240).optional().default(""),
});
export type ScrapedJob = z.infer<typeof scrapedJobSchema>;

export const filterAppliedJobsSchema = z.object({
  jobs: z.array(scrapedJobSchema).min(1).max(2000),
});
export type FilterAppliedJobsInput = z.infer<typeof filterAppliedJobsSchema>;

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
  resumeFile: resumeFilePayloadSchema.optional(),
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
  resumeFile: resumeFilePayloadSchema.optional(),
  profileId: z.string().trim().min(1).optional(),
});
export type ManualResumeEventInput = z.infer<typeof manualResumeEventSchema>;

export const resumeEventQuerySchema = z.object({
  q: z.string().optional(),
  company: z.string().optional(),
  title: z.string().optional(),
  jobUrl: z.string().optional(),
  keyword: z.string().optional(),
  sourceEvent: sourceEventSchema.optional(),
  status: applicationStatusSchema.optional(),
  hasPhone: z.preprocess(
    (value) => value === "true" ? true : value === "false" ? false : value,
    z.boolean(),
  ).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  sort: z.enum(["newest", "oldest", "company", "title"]).optional().default("newest"),
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(100).optional().default(20),
  profileIds: z.string().trim().optional(),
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

const COMPANY_LEGAL_SUFFIXES = new Set([
  "ag", "bv", "co", "company", "corp", "corporation", "gmbh", "inc",
  "incorporated", "limited", "llc", "llp", "lp", "ltd", "nv", "plc",
  "pte", "pty", "sa", "sas",
]);

export function normalizeCompanyIdentityKey(value: string): string {
  const tokens = value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  if (tokens.length > 1 && tokens[0] === "the") tokens.shift();
  while (tokens.length > 1 && COMPANY_LEGAL_SUFFIXES.has(tokens[tokens.length - 1]!)) {
    tokens.pop();
  }
  return tokens.join("") || normalizeCompanyMatchKey(value);
}

export const savedFilterSchema = z.object({
  name: z.string().trim().min(1).max(120),
  filters: resumeEventQuerySchema.partial(),
});
export type SavedFilterInput = z.infer<typeof savedFilterSchema>;

export type ResumeEventDto = {
  id: string;
  owner: ProfileSummary;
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
  applicationEvents: ApplicationEventDto[];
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
  resumeText: string;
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
  distinctCompanies: number;
  distinctTitles: number;
  topCompanies: Array<{
    companyName: string;
    count: number;
    lastActivityAt: string;
    statusCounts: Partial<Record<ApplicationStatus, number>>;
  }>;
  topTitles: Array<{
    jobTitle: string;
    count: number;
    lastActivityAt: string;
    statusCounts: Partial<Record<ApplicationStatus, number>>;
  }>;
  dailyActivity: Array<{ day: string; count: number }>;
  weeklyActivity: Array<{ week: string; count: number }>;
  recentEvents: ResumeEventDto[];
};
