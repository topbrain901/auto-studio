import type { Prisma } from "@prisma/client";
import type { ResumeEventDto } from "@rorex/shared";
import { resumePlainText } from "./resumeText.js";
import {
  applicationEventSelect,
  toApplicationEventDto,
} from "../services/applicationEvents.js";

export const resumeEventDtoSelect = {
  id: true,
  userId: true,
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
  user: {
    select: {
      id: true,
      email: true,
      displayName: true,
      interviewPrompt: true,
      role: true,
    },
  },
  applicationEvents: {
    select: applicationEventSelect,
    orderBy: [{ startAt: "asc" }, { createdAt: "asc" }],
  },
} satisfies Prisma.TailoredResumeEventSelect;

export const resumeEventDetailSelect = {
  ...resumeEventDtoSelect,
  resumeJson: true,
} satisfies Prisma.TailoredResumeEventSelect;

type ResumeEventForDto = Prisma.TailoredResumeEventGetPayload<{ select: typeof resumeEventDtoSelect }> & {
  resumeJson?: unknown;
};

export function toResumeEventDto(event: ResumeEventForDto): ResumeEventDto {
  return {
    id: event.id,
    owner: event.user,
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
    applicationEvents: event.applicationEvents.map(toApplicationEventDto),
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
    resumeText: resumePlainText(event.resumeJson),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}
