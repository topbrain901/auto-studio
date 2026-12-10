import { Prisma, type ApplicationStatus, type InterviewRoundType } from "@prisma/client";
import {
  APPLICATION_STATUS_RANK,
  isAppliedStatus,
  type ApplicationStatus as SharedApplicationStatus,
  type ApplicationEventDto,
  type CalendarEventDto,
  type CreateApplicationEventInput,
  type UpdateApplicationEventInput,
} from "@rorex/shared";
import { prisma } from "../db.js";
import {
  moveBoardItemToStage,
  statusForRoundType,
  syncBoardItemToApplicationStatus,
} from "../utils/progressBoard.js";
import { visibleOwnerWhere, type ProfileViewer } from "../utils/profileScope.js";

const TERMINAL_STATUSES: ApplicationStatus[] = ["OFFER", "REJECTED", "GHOSTED", "WITHDRAWN"];

export const applicationEventSelect = {
  id: true,
  applicationId: true,
  title: true,
  roundType: true,
  outcome: true,
  startAt: true,
  endAt: true,
  isAllDay: true,
  timeZone: true,
  location: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ApplicationEventSelect;

export type ApplicationEventForDto = Prisma.ApplicationEventGetPayload<{
  select: typeof applicationEventSelect;
}>;

export function toApplicationEventDto(event: ApplicationEventForDto): ApplicationEventDto {
  return {
    id: event.id,
    applicationId: event.applicationId,
    title: event.title,
    roundType: event.roundType,
    outcome: event.outcome,
    startAt: event.startAt.toISOString(),
    endAt: event.endAt?.toISOString() ?? null,
    isAllDay: event.isAllDay,
    timeZone: event.timeZone,
    location: event.location,
    notes: event.notes,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

function shouldAdvanceStatus(current: ApplicationStatus, roundType: InterviewRoundType) {
  const next = statusForRoundType(roundType);
  if (!next || TERMINAL_STATUSES.includes(current)) return null;
  return APPLICATION_STATUS_RANK[next] > APPLICATION_STATUS_RANK[current as SharedApplicationStatus]
    ? next
    : null;
}

export async function createApplicationEvent(
  actor: ProfileViewer,
  applicationId: string,
  input: CreateApplicationEventInput,
  targetStageId?: string,
) {
  return prisma.$transaction(async (tx) => {
    const application = await tx.tailoredResumeEvent.findFirst({
      where: { id: applicationId, ...visibleOwnerWhere(actor) },
      select: { id: true, status: true, appliedAt: true, userId: true },
    });
    if (!application) return null;
    const userId = application.userId;

    if (targetStageId) {
      const moved = await moveBoardItemToStage(userId, application.id, targetStageId, tx);
      if (!moved) return null;
    } else {
      const nextStatus = shouldAdvanceStatus(application.status, input.roundType);
      if (nextStatus) {
        await tx.tailoredResumeEvent.update({
          where: { id: application.id },
          data: {
            status: nextStatus,
            statusUpdatedAt: new Date(),
            appliedAt: isAppliedStatus(nextStatus)
              ? application.appliedAt ?? new Date()
              : null,
          },
        });
        await syncBoardItemToApplicationStatus(userId, application.id, nextStatus, tx);
      } else {
        await syncBoardItemToApplicationStatus(userId, application.id, application.status, tx);
      }
    }

    return tx.applicationEvent.create({
      data: {
        userId,
        applicationId: application.id,
        title: input.title,
        roundType: input.roundType,
        outcome: input.outcome,
        startAt: new Date(input.startAt),
        endAt: input.endAt ? new Date(input.endAt) : null,
        isAllDay: input.isAllDay,
        timeZone: input.timeZone,
        location: input.location ?? null,
        notes: input.notes ?? null,
      },
      select: applicationEventSelect,
    });
  });
}

export async function updateApplicationEvent(
  actor: ProfileViewer,
  applicationId: string,
  applicationEventId: string,
  input: UpdateApplicationEventInput,
) {
  return prisma.$transaction(async (tx) => {
    const event = await tx.applicationEvent.findFirst({
      where: {
        id: applicationEventId,
        applicationId,
        ...visibleOwnerWhere(actor),
        application: visibleOwnerWhere(actor),
      },
      select: {
        ...applicationEventSelect,
        userId: true,
        application: { select: { status: true, appliedAt: true } },
      },
    });
    if (!event) return null;
    const userId = event.userId;

    const startAt = input.startAt ?? event.startAt.toISOString();
    const endAt = input.endAt === undefined ? event.endAt?.toISOString() ?? null : input.endAt;
    if (endAt && new Date(endAt) < new Date(startAt)) {
      const error = new Error("End time must not be before start time.") as Error & { status?: number };
      error.status = 400;
      throw error;
    }

    const nextStatus = input.roundType && input.roundType !== event.roundType
      ? shouldAdvanceStatus(event.application.status, input.roundType)
      : null;
    if (nextStatus) {
      await tx.tailoredResumeEvent.update({
        where: { id: applicationId },
        data: {
          status: nextStatus,
          statusUpdatedAt: new Date(),
          appliedAt: isAppliedStatus(nextStatus)
            ? event.application.appliedAt ?? new Date()
            : null,
        },
      });
      await syncBoardItemToApplicationStatus(userId, applicationId, nextStatus, tx);
    }

    return tx.applicationEvent.update({
      where: { id: event.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.roundType !== undefined ? { roundType: input.roundType } : {}),
        ...(input.outcome !== undefined ? { outcome: input.outcome } : {}),
        ...(input.startAt !== undefined ? { startAt: new Date(input.startAt) } : {}),
        ...(input.endAt !== undefined ? { endAt: input.endAt ? new Date(input.endAt) : null } : {}),
        ...(input.isAllDay !== undefined ? { isAllDay: input.isAllDay } : {}),
        ...(input.timeZone !== undefined ? { timeZone: input.timeZone } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      select: applicationEventSelect,
    });
  });
}

export async function deleteApplicationEvent(
  actor: ProfileViewer,
  applicationId: string,
  applicationEventId: string,
) {
  const event = await prisma.applicationEvent.findFirst({
    where: {
      id: applicationEventId,
      applicationId,
      ...visibleOwnerWhere(actor),
      application: visibleOwnerWhere(actor),
    },
    select: { id: true },
  });
  if (!event) return false;
  await prisma.applicationEvent.delete({ where: { id: event.id } });
  return true;
}

export function applicationEventToCalendarEvent(
  event: ApplicationEventForDto,
  application: {
    id: string;
    companyName: string;
    jobTitle: string;
    jobDescription?: string | null;
    jobUrl?: string | null;
  },
): Omit<CalendarEventDto, "owner"> {
  const applicationLabel = [application.companyName, application.jobTitle].filter(Boolean).join(" — ") || "Application";
  return {
    id: event.id,
    source: "rorex",
    title: event.title,
    roundType: event.roundType,
    outcome: event.outcome,
    startAt: event.startAt.toISOString(),
    endAt: event.endAt?.toISOString() ?? null,
    isAllDay: event.isAllDay,
    timeZone: event.timeZone,
    location: event.location,
    notes: event.notes,
    applicationId: application.id,
    applicationLabel,
    companyName: application.companyName,
    jobTitle: application.jobTitle,
    jobDescription: (application.jobDescription || "").slice(0, 8000),
    jobUrl: application.jobUrl || "",
    color: "#1a73e8",
    textColor: "#ffffff",
    calendarId: null,
    calendarName: "Rorex interviews",
    htmlLink: null,
    writable: true,
  };
}
