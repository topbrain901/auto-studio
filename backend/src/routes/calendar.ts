import { Router } from "express";
import {
  calendarEventInputSchema,
  calendarRangeQuerySchema,
} from "@rorex/shared";
import { requireAuth } from "../auth/middleware.js";
import { prisma } from "../db.js";
import {
  applicationEventSelect,
  applicationEventToCalendarEvent,
  createApplicationEvent,
} from "../services/applicationEvents.js";
import { resolveProfileScope } from "../utils/profileScope.js";

export const calendarRouter = Router();

calendarRouter.get("/calendar/events", requireAuth, async (req, res, next) => {
  try {
    const range = calendarRangeQuerySchema.parse(req.query);
    const { ids: userIds } = await resolveProfileScope(range.profileIds, req.user!);
    const events = await prisma.applicationEvent.findMany({
      where: {
        userId: { in: userIds },
        startAt: { lt: new Date(range.end) },
        OR: [
          { endAt: { gt: new Date(range.start) } },
          { endAt: null, startAt: { gte: new Date(range.start) } },
        ],
      },
      select: {
        ...applicationEventSelect,
        application: {
          select: {
            id: true,
            companyName: true,
            extractedCompanyName: true,
            jobTitle: true,
            extractedJobTitle: true,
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
        },
      },
      orderBy: { startAt: "asc" },
    });

    res.json({
      events: events.map((event) =>
        ({
          ...applicationEventToCalendarEvent(event, {
            id: event.application.id,
            companyName: event.application.companyName || event.application.extractedCompanyName,
            jobTitle: event.application.jobTitle || event.application.extractedJobTitle,
          }),
          owner: event.application.user,
        }),
      ),
    });
  } catch (error) {
    next(error);
  }
});

calendarRouter.post("/calendar/events", requireAuth, async (req, res, next) => {
  try {
    const input = calendarEventInputSchema.parse(req.body);
    const event = await createApplicationEvent(
      req.user!.id,
      input.applicationId,
      {
        title: input.title,
        roundType: input.roundType,
        outcome: input.outcome,
        startAt: input.startAt,
        endAt: input.endAt,
        isAllDay: input.isAllDay,
        timeZone: input.timeZone,
        location: input.location,
        notes: input.notes,
      },
      input.targetStageId,
    );
    if (!event) {
      res.status(404).json({ error: "Application or progress stage not found." });
      return;
    }
    res.status(201).json({ applicationEventId: event.id });
  } catch (error) {
    next(error);
  }
});
