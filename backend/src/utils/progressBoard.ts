import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_RANK,
  isAppliedStatus,
  type ApplicationStatus,
} from "@rorex/shared";
import type { InterviewRoundType, Prisma, PrismaClient, ProgressStage } from "@prisma/client";
import { prisma } from "../db.js";

export const BUILT_IN_STAGE_NAMES: Record<ApplicationStatus, string> = {
  TAILORED: "Tailored",
  APPLIED: "Applied",
  SCREENING: "Screening",
  HR_CALL: "HR Call",
  TECHNICAL: "Technical",
  FINAL: "Final",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
  WITHDRAWN: "Withdrawn",
};

const ROUND_TYPE_STATUS: Partial<Record<InterviewRoundType, ApplicationStatus>> = {
  SCREENING: "SCREENING",
  HR: "HR_CALL",
  TECHNICAL: "TECHNICAL",
  FINAL: "FINAL",
};

export function statusForRoundType(roundType: InterviewRoundType) {
  return ROUND_TYPE_STATUS[roundType] ?? null;
}

export function isVisibleProgressStage(stage: { status: ApplicationStatus | null }) {
  return stage.status !== "APPLIED";
}

type ProgressDb = PrismaClient | Prisma.TransactionClient;

function isBuiltInStage(stage: Pick<ProgressStage, "isSystem" | "status">): stage is typeof stage & {
  status: ApplicationStatus;
} {
  return stage.isSystem && stage.status != null;
}

export function orderStagesWithMissingBuiltIns(stages: ProgressStage[]): ProgressStage[] {
  const ordered = [...stages].sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
  const builtIns = new Map<ApplicationStatus, ProgressStage>();
  const customAfter = new Map<ApplicationStatus | null, ProgressStage[]>();
  let previousStatus: ApplicationStatus | null = null;

  for (const stage of ordered) {
    if (isBuiltInStage(stage)) {
      builtIns.set(stage.status, stage);
      previousStatus = stage.status;
    } else {
      const group = customAfter.get(previousStatus) ?? [];
      group.push(stage);
      customAfter.set(previousStatus, group);
    }
  }

  return [
    ...(customAfter.get(null) ?? []),
    ...APPLICATION_STATUSES.flatMap((status) => {
      const stage = builtIns.get(status);
      return stage ? [stage, ...(customAfter.get(status) ?? [])] : [];
    }),
  ];
}

export async function ensureBuiltInProgressStages(
  userId: string,
  db: ProgressDb = prisma,
): Promise<ProgressStage[]> {
  let stages = await db.progressStage.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  });
  const existingStatuses = new Set(stages.filter(isBuiltInStage).map((stage) => stage.status));
  const missingStatuses = APPLICATION_STATUSES.filter((status) => !existingStatuses.has(status));

  if (missingStatuses.length) {
    let position = stages.reduce((maximum, stage) => Math.max(maximum, stage.position), -1) + 1;
    await db.progressStage.createMany({
      data: missingStatuses.map((status) => ({
        userId,
        name: BUILT_IN_STAGE_NAMES[status],
        status,
        position: position++,
        isSystem: true,
      })),
      skipDuplicates: true,
    });
    stages = await db.progressStage.findMany({
      where: { userId },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });

    const normalized = orderStagesWithMissingBuiltIns(stages);
    await Promise.all(
      normalized.map((stage, index) =>
        db.progressStage.update({
          where: { id: stage.id },
          data: isBuiltInStage(stage)
            ? { name: BUILT_IN_STAGE_NAMES[stage.status], isSystem: true, position: index }
            : { position: index },
        }),
      ),
    );
  }

  if (!missingStatuses.length) return stages;
  return db.progressStage.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  });
}

export async function syncBoardItemToApplicationStatus(
  userId: string,
  eventId: string,
  status: ApplicationStatus,
  db: ProgressDb = prisma,
): Promise<boolean> {
  await ensureBuiltInProgressStages(userId, db);
  const targetStage = await db.progressStage.findUnique({
    where: { userId_status: { userId, status } },
    select: { id: true },
  });
  if (!targetStage) return false;

  const lastItem = await db.progressBoardItem.findFirst({
    where: { userId, stageId: targetStage.id },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  const item = await db.progressBoardItem.findFirst({
    where: { userId, eventId },
    select: { id: true, stageId: true },
  });
  if (!item) {
    await db.progressBoardItem.create({
      data: {
        userId,
        eventId,
        stageId: targetStage.id,
        position: (lastItem?.position ?? -1) + 1,
      },
    });
    return true;
  }
  if (targetStage.id === item.stageId) return false;

  await db.progressBoardItem.update({
    where: { id: item.id },
    data: { stageId: targetStage.id, position: (lastItem?.position ?? -1) + 1 },
  });
  return true;
}

export async function moveBoardItemToStage(
  userId: string,
  eventId: string,
  stageId: string,
  db: ProgressDb = prisma,
): Promise<{ status: ApplicationStatus | null } | null> {
  await ensureBuiltInProgressStages(userId, db);
  const [application, stage, item] = await Promise.all([
    db.tailoredResumeEvent.findFirst({
      where: { id: eventId, userId },
      select: { id: true, status: true, appliedAt: true },
    }),
    db.progressStage.findFirst({
      where: { id: stageId, userId },
      select: { id: true, status: true, isSystem: true },
    }),
    db.progressBoardItem.findFirst({
      where: { userId, eventId },
      select: { id: true, stageId: true },
    }),
  ]);
  if (!application || !stage) return null;

  if (!item || item.stageId !== stage.id) {
    const lastItem = await db.progressBoardItem.findFirst({
      where: { userId, stageId: stage.id },
      orderBy: { position: "desc" },
      select: { position: true },
    });
    if (item) {
      await db.progressBoardItem.update({
        where: { id: item.id },
        data: { stageId: stage.id, position: (lastItem?.position ?? -1) + 1 },
      });
    } else {
      await db.progressBoardItem.create({
        data: {
          userId,
          eventId,
          stageId: stage.id,
          position: (lastItem?.position ?? -1) + 1,
        },
      });
    }
  }

  if (stage.isSystem && stage.status && stage.status !== application.status) {
    await db.tailoredResumeEvent.update({
      where: { id: application.id },
      data: {
        status: stage.status,
        statusUpdatedAt: new Date(),
        appliedAt: isAppliedStatus(stage.status)
          ? application.appliedAt ?? new Date()
          : null,
      },
    });
  }
  return { status: stage.isSystem ? stage.status : null };
}

export async function reconcileApplicationEventProgress(
  userId: string,
  stages: ProgressStage[],
) {
  const applications = await prisma.tailoredResumeEvent.findMany({
    where: {
      userId,
      applicationEvents: { some: {} },
      OR: [
        { progressBoardItem: null },
        { status: { in: ["TAILORED", "APPLIED"] } },
      ],
    },
    select: {
      id: true,
      status: true,
      appliedAt: true,
      progressBoardItem: { select: { stageId: true } },
      applicationEvents: { select: { roundType: true } },
    },
  });
  if (!applications.length) return;

  const stageByStatus = new Map(
    stages
      .filter((stage): stage is ProgressStage & { status: ApplicationStatus } => stage.status != null)
      .map((stage) => [stage.status, stage.id]),
  );
  const stageIds = [...stageByStatus.values()];
  const positionGroups = await prisma.progressBoardItem.groupBy({
    by: ["stageId"],
    where: { userId, stageId: { in: stageIds } },
    _max: { position: true },
  });
  const nextPosition = new Map(
    positionGroups.map((group) => [group.stageId, (group._max.position ?? -1) + 1]),
  );
  const writes: Prisma.PrismaPromise<unknown>[] = [];

  for (const application of applications) {
    const eventStatus = application.applicationEvents.reduce<ApplicationStatus>(
      (highest, event) => {
        const status = statusForRoundType(event.roundType);
        return status && APPLICATION_STATUS_RANK[status] > APPLICATION_STATUS_RANK[highest]
          ? status
          : highest;
      },
      application.status,
    );
    const stageId = stageByStatus.get(eventStatus);
    if (!stageId) continue;

    if (eventStatus !== application.status) {
      writes.push(prisma.tailoredResumeEvent.update({
        where: { id: application.id },
        data: {
          status: eventStatus,
          statusUpdatedAt: new Date(),
          appliedAt: isAppliedStatus(eventStatus)
            ? application.appliedAt ?? new Date()
            : null,
        },
      }));
    }
    if (!application.progressBoardItem || application.progressBoardItem.stageId !== stageId) {
      const position = nextPosition.get(stageId) ?? 0;
      nextPosition.set(stageId, position + 1);
      writes.push(prisma.progressBoardItem.upsert({
        where: { eventId: application.id },
        update: { stageId, position },
        create: { userId, eventId: application.id, stageId, position },
      }));
    }
  }

  if (writes.length) await prisma.$transaction(writes);
}
