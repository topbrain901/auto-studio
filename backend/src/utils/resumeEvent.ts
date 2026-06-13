import type { Prisma } from "@prisma/client";
import type { InterviewRoundDto, ResumeEventDto } from "@rorex/shared";

export const interviewRoundDtoSelect = {
  id: true,
  eventId: true,
  roundType: true,
  scheduledAt: true,
  outcome: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.InterviewRoundSelect;

export const resumeEventDtoSelect = {
  id: true,
  jobUrl: true,
  jobDescription: true,
  companyName: true,
  jobTitle: true,
  recruiterPhone: true,
  recruiterName: true,
  recruiterEmail: true,
  status: true,
  appliedAt: true,
  statusUpdatedAt: true,
  notes: true,
  resumeFilename: true,
  downloadId: true,
  sourceEvent: true,
  extractedCompanyName: true,
  extractedJobTitle: true,
  keywords: true,
  fromCache: true,
  skippedDownload: true,
  resumeFileSize: true,
  resumeMimeType: true,
  resumeStoredAt: true,
  screenshotSize: true,
  screenshotMime: true,
  resumeScreenshotSize: true,
  resumeScreenshotMime: true,
  createdAt: true,
  updatedAt: true,
  interviewRounds: {
    select: interviewRoundDtoSelect,
    orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }],
  },
} satisfies Prisma.TailoredResumeEventSelect;

type ResumeEventForDto = Prisma.TailoredResumeEventGetPayload<{ select: typeof resumeEventDtoSelect }>;
type InterviewRoundForDto = Prisma.InterviewRoundGetPayload<{ select: typeof interviewRoundDtoSelect }>;

export function toInterviewRoundDto(round: InterviewRoundForDto): InterviewRoundDto {
  return {
    id: round.id,
    eventId: round.eventId,
    roundType: round.roundType,
    scheduledAt: round.scheduledAt?.toISOString() ?? null,
    outcome: round.outcome,
    notes: round.notes,
    createdAt: round.createdAt.toISOString(),
    updatedAt: round.updatedAt.toISOString(),
  };
}

export function toResumeEventDto(event: ResumeEventForDto): ResumeEventDto {
  return {
    id: event.id,
    jobUrl: event.jobUrl,
    jobDescription: event.jobDescription,
    companyName: event.companyName,
    jobTitle: event.jobTitle,
    recruiterPhone: event.recruiterPhone,
    recruiterName: event.recruiterName,
    recruiterEmail: event.recruiterEmail,
    status: event.status,
    appliedAt: event.appliedAt?.toISOString() ?? null,
    statusUpdatedAt: event.statusUpdatedAt?.toISOString() ?? null,
    notes: event.notes,
    interviewRounds: event.interviewRounds.map(toInterviewRoundDto),
    resumeFilename: event.resumeFilename,
    downloadId: event.downloadId,
    sourceEvent: event.sourceEvent,
    extractedCompanyName: event.extractedCompanyName,
    extractedJobTitle: event.extractedJobTitle,
    keywords: event.keywords,
    fromCache: event.fromCache,
    skippedDownload: event.skippedDownload,
    hasResumeFile: event.resumeFileSize != null,
    resumeFileSize: event.resumeFileSize,
    resumeMimeType: event.resumeMimeType,
    resumeStoredAt: event.resumeStoredAt?.toISOString() ?? null,
    hasJdScreenshot: event.screenshotSize != null,
    jdScreenshotSize: event.screenshotSize,
    jdScreenshotMime: event.screenshotMime,
    hasResumeScreenshot: event.resumeScreenshotSize != null,
    resumeScreenshotSize: event.resumeScreenshotSize,
    resumeScreenshotMime: event.resumeScreenshotMime,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}
