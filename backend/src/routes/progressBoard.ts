import { Router } from "express";
import { Prisma, type ApplicationStatus } from "@prisma/client";
import {
  APPLICATION_STATUSES,
  createProgressBoardItemSchema,
  createProgressStageSchema,
  isAppliedStatus,
  moveProgressBoardItemSchema,
  progressBoardCandidatesQuerySchema,
  progressBoardQuerySchema,
  updateProgressStageSchema,
  type ProgressBoardItemDto,
  type ProgressStageDto,
} from "@rorex/shared";
import { requireAuth } from "../auth/middleware.js";
import { prisma } from "../db.js";
import {
  applicationEventSelect,
  toApplicationEventDto,
} from "../services/applicationEvents.js";
import {
  ensureBuiltInProgressStages,
  isVisibleProgressStage,
  reconcileApplicationEventProgress,
} from "../utils/progressBoard.js";
import { editableProfileId, resolveProfileScope, visibleOwnerWhere } from "../utils/profileScope.js";

export const progressBoardRouter = Router();

const progressBoardEventSelect = {
  id: true,
  companyName: true,
  extractedCompanyName: true,
  jobTitle: true,
  extractedJobTitle: true,
  status: true,
  resumeFilename: true,
  jobUrl: true,
  appliedAt: true,
  statusUpdatedAt: true,
  user: {
    select: {
      id: true,
      email: true,
      displayName: true,
      interviewPrompt: true,
      role: true,
    },
  },
} satisfies Prisma.TailoredResumeEventSelect;

const progressBoardItemSelect = {
  id: true,
  eventId: true,
  stageId: true,
  position: true,
  event: {
    select: {
      ...progressBoardEventSelect,
      applicationEvents: {
        select: applicationEventSelect,
        orderBy: [{ startAt: "asc" }, { createdAt: "asc" }],
      },
    },
  },
} satisfies Prisma.ProgressBoardItemSelect;

type ItemForDto = Prisma.ProgressBoardItemGetPayload<{ select: typeof progressBoardItemSelect }>;

function toProgressBoardItemDto(item: ItemForDto): ProgressBoardItemDto {
  return {
    id: item.id,
    eventId: item.eventId,
    stageId: item.stageId,
    position: item.position,
    event: {
      id: item.event.id,
      companyName: item.event.companyName || item.event.extractedCompanyName,
      jobTitle: item.event.jobTitle || item.event.extractedJobTitle,
      status: item.event.status,
      resumeFilename: item.event.resumeFilename,
      jobUrl: item.event.jobUrl,
      appliedAt: item.event.appliedAt?.toISOString() ?? null,
      statusUpdatedAt: item.event.statusUpdatedAt?.toISOString() ?? null,
      owner: item.event.user,
    },
    events: item.event.applicationEvents.map(toApplicationEventDto),
  };
}

function toProgressStageDto(stage: {
  id: string;
  name: string;
  status: ApplicationStatus | null;
  position: number;
  isSystem: boolean;
}): ProgressStageDto {
  return {
    id: stage.id,
    name: stage.name,
    status: stage.status,
    position: stage.position,
    isSystem: stage.isSystem,
  };
}

async function resequenceItems(
  tx: Prisma.TransactionClient,
  itemIds: string[],
) {
  await Promise.all(
    itemIds.map((id, position) =>
      tx.progressBoardItem.update({
        where: { id },
        data: { position },
      }),
    ),
  );
}

progressBoardRouter.get("/progress-board", requireAuth, async (req, res, next) => {
  try {
    const query = progressBoardQuerySchema.parse(req.query);
    const scope = await resolveProfileScope(query.profileIds, req.user!);
    const boardOwnerId = editableProfileId(scope.ids, req.user!);
    if (!boardOwnerId) {
      const q = query.q.trim();
      const requestedStatus = query.stageId?.startsWith("status:")
        ? query.stageId.slice("status:".length) as ApplicationStatus
        : null;
      const statuses = requestedStatus && APPLICATION_STATUSES.includes(requestedStatus)
        ? [requestedStatus]
        : APPLICATION_STATUSES;
      const pageResults = await Promise.all(statuses.map(async (status) => {
        const where: Prisma.TailoredResumeEventWhereInput = {
          userId: { in: scope.ids },
          status,
          ...(q ? {
            OR: [
              { companyName: { contains: q, mode: "insensitive" } },
              { extractedCompanyName: { contains: q, mode: "insensitive" } },
              { jobTitle: { contains: q, mode: "insensitive" } },
              { extractedJobTitle: { contains: q, mode: "insensitive" } },
              { resumeFilename: { contains: q, mode: "insensitive" } },
            ],
          } : {}),
        };
        const [total, events] = await Promise.all([
          prisma.tailoredResumeEvent.count({ where }),
          prisma.tailoredResumeEvent.findMany({
            where,
            orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
            select: {
              ...progressBoardEventSelect,
              applicationEvents: {
                select: applicationEventSelect,
                orderBy: [{ startAt: "asc" }, { createdAt: "asc" }],
              },
            },
          }),
        ]);
        const stageId = `status:${status}`;
        return {
          stageId,
          total,
          items: events.map((event, index) => ({
            id: `aggregate:${event.id}`,
            eventId: event.id,
            stageId,
            position: (query.page - 1) * query.pageSize + index,
            event: {
              id: event.id,
              companyName: event.companyName || event.extractedCompanyName,
              jobTitle: event.jobTitle || event.extractedJobTitle,
              status: event.status,
              resumeFilename: event.resumeFilename,
              jobUrl: event.jobUrl,
              appliedAt: event.appliedAt?.toISOString() ?? null,
              statusUpdatedAt: event.statusUpdatedAt?.toISOString() ?? null,
              owner: event.user,
            },
            events: event.applicationEvents.map(toApplicationEventDto),
          })),
        };
      }));

      res.json({
        readOnly: req.user!.role !== "admin",
        boardMode: "status",
        stages: APPLICATION_STATUSES.map((status, position) => ({
          id: `status:${status}`,
          name: status.toLowerCase().replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase()),
          status,
          position,
          isSystem: true,
        })),
        items: pageResults.flatMap((result) => result.items),
        pagination: Object.fromEntries(pageResults.map((result) => [
          result.stageId,
          {
            page: query.page,
            pageSize: query.pageSize,
            total: result.total,
            totalPages: Math.ceil(result.total / query.pageSize),
          },
        ])),
      });
      return;
    }
    const userId = boardOwnerId;
    const stages = await ensureBuiltInProgressStages(userId);
    await reconcileApplicationEventProgress(userId, stages);
    const visibleStages = stages.filter(isVisibleProgressStage);
    const targetStages = query.stageId
      ? visibleStages.filter((stage) => stage.id === query.stageId)
      : visibleStages;
    if (query.stageId && !targetStages.length) {
      res.status(404).json({ error: "Progress stage not found." });
      return;
    }

    const q = query.q.trim();
    const pageResults = await Promise.all(targetStages.map(async (stage) => {
      const where: Prisma.ProgressBoardItemWhereInput = {
        userId,
        stageId: stage.id,
        ...(q
          ? {
              event: {
                OR: [
                  { companyName: { contains: q, mode: "insensitive" } },
                  { extractedCompanyName: { contains: q, mode: "insensitive" } },
                  { jobTitle: { contains: q, mode: "insensitive" } },
                  { extractedJobTitle: { contains: q, mode: "insensitive" } },
                  { resumeFilename: { contains: q, mode: "insensitive" } },
                ],
              },
            }
          : {}),
      };
      const [total, items] = await Promise.all([
        prisma.progressBoardItem.count({ where }),
        prisma.progressBoardItem.findMany({
          where,
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: progressBoardItemSelect,
        }),
      ]);
      return { stageId: stage.id, total, items };
    }));

    res.json({
      readOnly: false,
      boardMode: "profile",
      stages: visibleStages.map(toProgressStageDto),
      items: pageResults.flatMap((result) => result.items.map(toProgressBoardItemDto)),
      pagination: Object.fromEntries(pageResults.map((result) => [
        result.stageId,
        {
          page: query.page,
          pageSize: query.pageSize,
          total: result.total,
          totalPages: Math.ceil(result.total / query.pageSize),
        },
      ])),
    });
  } catch (error) {
    next(error);
  }
});

progressBoardRouter.get("/progress-board/candidates", requireAuth, async (req, res, next) => {
  try {
    const query = progressBoardCandidatesQuerySchema.parse(req.query);
    const q = query.q.trim();
    const scope = await resolveProfileScope(query.profileIds, req.user!);
    const events = await prisma.tailoredResumeEvent.findMany({
      where: {
        userId: { in: scope.ids },
        ...(query.includeAdded ? {} : { progressBoardItem: null }),
        ...(q
          ? {
              OR: [
                { companyName: { contains: q, mode: "insensitive" } },
                { extractedCompanyName: { contains: q, mode: "insensitive" } },
                { jobTitle: { contains: q, mode: "insensitive" } },
                { extractedJobTitle: { contains: q, mode: "insensitive" } },
                { resumeFilename: { contains: q, mode: "insensitive" } },
                { jobDescription: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      take: 20,
      select: {
        id: true,
        companyName: true,
        extractedCompanyName: true,
        jobTitle: true,
        extractedJobTitle: true,
        status: true,
        resumeFilename: true,
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            interviewPrompt: true,
            role: true,
          },
        },
      },
    });
    res.json({
      events: events.map(({ extractedCompanyName, extractedJobTitle, user, ...event }) => ({
        ...event,
        companyName: event.companyName || extractedCompanyName,
        jobTitle: event.jobTitle || extractedJobTitle,
        owner: user,
      })),
    });
  } catch (error) {
    next(error);
  }
});

progressBoardRouter.post("/progress-board/items", requireAuth, async (req, res, next) => {
  try {
    const input = createProgressBoardItemSchema.parse(req.body);
    const eventOwner = await prisma.tailoredResumeEvent.findFirst({
      where: { id: input.eventId, ...visibleOwnerWhere(req.user!) },
      select: { userId: true },
    });
    if (!eventOwner) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }
    const userId = eventOwner.userId;
    const existingItem = await prisma.progressBoardItem.findFirst({
      where: { userId, eventId: input.eventId },
      select: { id: true },
    });
    if (existingItem) {
      res.status(409).json({
        error: "Application is already on the progress board.",
        code: "already_added",
        itemId: existingItem.id,
      });
      return;
    }

    const item = await prisma.$transaction(async (tx) => {
      await ensureBuiltInProgressStages(userId, tx);
      const event = await tx.tailoredResumeEvent.findFirst({
        where: { id: input.eventId, userId },
        select: { id: true, status: true },
      });
      if (!event) return null;

      const stage = await tx.progressStage.findUnique({
        where: { userId_status: { userId, status: event.status } },
        select: { id: true },
      });
      if (!stage) throw new Error("Built-in progress stage not found.");
      const lastItem = await tx.progressBoardItem.findFirst({
        where: { userId, stageId: stage.id },
        orderBy: { position: "desc" },
        select: { position: true },
      });
      return tx.progressBoardItem.create({
        data: {
          userId,
          eventId: event.id,
          stageId: stage.id,
          position: (lastItem?.position ?? -1) + 1,
        },
        select: progressBoardItemSelect,
      });
    });
    if (!item) {
      res.status(404).json({ error: "Resume event not found." });
      return;
    }
    res.status(201).json({ item: toProgressBoardItemDto(item) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      res.status(409).json({ error: "Application is already on the progress board.", code: "already_added" });
      return;
    }
    next(error);
  }
});

progressBoardRouter.patch("/progress-board/items/:itemId", requireAuth, async (req, res, next) => {
  try {
    const input = moveProgressBoardItemSchema.parse(req.body);
    const itemId = String(req.params.itemId || "");

    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.progressBoardItem.findFirst({
        where: { id: itemId, ...visibleOwnerWhere(req.user!) },
        select: {
          id: true,
          userId: true,
          eventId: true,
          stageId: true,
          event: { select: { appliedAt: true } },
        },
      });
      if (!item) return null;
      const userId = item.userId;
      await ensureBuiltInProgressStages(userId, tx);
      const targetStage = await tx.progressStage.findFirst({
        where: { id: input.stageId, userId },
        select: { id: true, status: true, isSystem: true },
      });
      if (!targetStage) return null;

      const targetItems = await tx.progressBoardItem.findMany({
        where: { userId, stageId: targetStage.id, id: { not: item.id } },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      const insertionPosition = Math.min(input.position ?? targetItems.length, targetItems.length);
      targetItems.splice(insertionPosition, 0, { id: item.id });

      let sourceItemIds: string[] = [];
      if (item.stageId !== targetStage.id) {
        const sourceItems = await tx.progressBoardItem.findMany({
          where: { userId, stageId: item.stageId, id: { not: item.id } },
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
          select: { id: true },
        });
        sourceItemIds = sourceItems.map((sourceItem) => sourceItem.id);
      }

      await tx.progressBoardItem.update({
        where: { id: item.id },
        data: { stageId: targetStage.id, position: insertionPosition },
      });
      await resequenceItems(tx, targetItems.map((targetItem) => targetItem.id));
      if (sourceItemIds.length) await resequenceItems(tx, sourceItemIds);

      if (targetStage.isSystem && targetStage.status) {
        await tx.tailoredResumeEvent.update({
          where: { id: item.eventId },
          data: {
            status: targetStage.status,
            statusUpdatedAt: new Date(),
            appliedAt: isAppliedStatus(targetStage.status)
              ? item.event.appliedAt ?? new Date()
              : null,
          },
        });
      }

      return tx.progressBoardItem.findUnique({
        where: { id: item.id },
        select: progressBoardItemSelect,
      });
    });

    if (!result) {
      res.status(404).json({ error: "Progress board item or stage not found." });
      return;
    }
    res.json({ item: toProgressBoardItemDto(result) });
  } catch (error) {
    next(error);
  }
});

progressBoardRouter.delete("/progress-board/items/:itemId", requireAuth, async (req, res, next) => {
  try {
    const itemId = String(req.params.itemId || "");
    const deleted = await prisma.$transaction(async (tx) => {
      const item = await tx.progressBoardItem.findFirst({
        where: { id: itemId, ...visibleOwnerWhere(req.user!) },
        select: { id: true, userId: true, stageId: true },
      });
      if (!item) return false;
      const userId = item.userId;
      await tx.progressBoardItem.delete({ where: { id: item.id } });
      const siblings = await tx.progressBoardItem.findMany({
        where: { userId, stageId: item.stageId },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      await resequenceItems(tx, siblings.map((sibling) => sibling.id));
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: "Progress board item not found." });
      return;
    }
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

progressBoardRouter.post("/progress-board/stages", requireAuth, async (req, res, next) => {
  try {
    const input = createProgressStageSchema.parse(req.body);
    const stage = await prisma.$transaction(async (tx) => {
      const anchor = input.afterStageId
        ? await tx.progressStage.findFirst({
            where: { id: input.afterStageId, ...visibleOwnerWhere(req.user!) },
            select: { userId: true, position: true },
          })
        : null;
      if (input.afterStageId && !anchor) return null;
      const userId = anchor?.userId ?? req.user!.id;
      await ensureBuiltInProgressStages(userId, tx);
      let position: number;
      if (anchor) {
        position = anchor.position + 1;
        await tx.progressStage.updateMany({
          where: { userId, position: { gte: position } },
          data: { position: { increment: 1 } },
        });
      } else {
        const lastStage = await tx.progressStage.findFirst({
          where: { userId },
          orderBy: { position: "desc" },
          select: { position: true },
        });
        position = (lastStage?.position ?? -1) + 1;
      }
      return tx.progressStage.create({
        data: { userId, name: input.name, position, isSystem: false },
      });
    });
    if (!stage) {
      res.status(404).json({ error: "Selected progress stage not found." });
      return;
    }
    res.status(201).json({ stage: toProgressStageDto(stage) });
  } catch (error) {
    next(error);
  }
});

progressBoardRouter.patch("/progress-board/stages/:stageId", requireAuth, async (req, res, next) => {
  try {
    const input = updateProgressStageSchema.parse(req.body);
    const stageId = String(req.params.stageId || "");
    const stage = await prisma.progressStage.findFirst({
      where: { id: stageId, ...visibleOwnerWhere(req.user!) },
    });
    if (!stage) {
      res.status(404).json({ error: "Progress stage not found." });
      return;
    }
    if (stage.isSystem || stage.status) {
      res.status(400).json({ error: "Built-in progress stages cannot be renamed." });
      return;
    }
    const updated = await prisma.progressStage.update({
      where: { id: stage.id },
      data: { name: input.name },
    });
    res.json({ stage: toProgressStageDto(updated) });
  } catch (error) {
    next(error);
  }
});

progressBoardRouter.delete("/progress-board/stages/:stageId", requireAuth, async (req, res, next) => {
  try {
    const stageId = String(req.params.stageId || "");
    const deleted = await prisma.$transaction(async (tx) => {
      const stage = await tx.progressStage.findFirst({
        where: { id: stageId, ...visibleOwnerWhere(req.user!) },
        select: { id: true, userId: true, status: true, isSystem: true, position: true },
      });
      if (!stage) return "missing" as const;
      const userId = stage.userId;
      await ensureBuiltInProgressStages(userId, tx);
      if (stage.isSystem || stage.status) return "system" as const;

      const items = await tx.progressBoardItem.findMany({
        where: { userId, stageId: stage.id },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { id: true, event: { select: { status: true } } },
      });
      const builtInStages = await tx.progressStage.findMany({
        where: { userId, isSystem: true, status: { not: null } },
        select: { id: true, status: true },
      });
      const stageByStatus = new Map(builtInStages.map((builtIn) => [builtIn.status, builtIn.id]));
      const nextPositionByStage = new Map<string, number>();

      for (const item of items) {
        const targetStageId = stageByStatus.get(item.event.status);
        if (!targetStageId) throw new Error(`Built-in progress stage missing for ${item.event.status}.`);
        let nextPosition = nextPositionByStage.get(targetStageId);
        if (nextPosition === undefined) {
          const lastItem = await tx.progressBoardItem.findFirst({
            where: { userId, stageId: targetStageId },
            orderBy: { position: "desc" },
            select: { position: true },
          });
          nextPosition = (lastItem?.position ?? -1) + 1;
        }
        await tx.progressBoardItem.update({
          where: { id: item.id },
          data: { stageId: targetStageId, position: nextPosition },
        });
        nextPositionByStage.set(targetStageId, nextPosition + 1);
      }

      await tx.progressStage.delete({ where: { id: stage.id } });
      await tx.progressStage.updateMany({
        where: { userId, position: { gt: stage.position } },
        data: { position: { decrement: 1 } },
      });
      return "deleted" as const;
    });

    if (deleted === "missing") {
      res.status(404).json({ error: "Progress stage not found." });
      return;
    }
    if (deleted === "system") {
      res.status(400).json({ error: "Built-in progress stages cannot be deleted." });
      return;
    }
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

