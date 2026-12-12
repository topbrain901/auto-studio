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
import { pushApplicationEventToGoogle } from "../services/googleCalendar.js";

const profileSelect = {
  id: true,
  email: true,
  displayName: true,
  interviewPrompt: true,
  role: true,
} as const;

function clip(value: string | null | undefined) {
  return (value || "").slice(0, 8000);
}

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
        userId: true,
        googleEventId: true,
        application: {
          select: {
            id: true,
            companyName: true,
            extractedCompanyName: true,
            jobTitle: true,
            extractedJobTitle: true,
            jobDescription: true,
            jobUrl: true,
            user: { select: profileSelect },
          },
        },
      },
      orderBy: { startAt: "asc" },
    });
    const linkedGoogleIds = events.flatMap((event) => event.googleEventId ? [event.googleEventId] : []);
    const googleUserIds = [...new Set([...userIds, req.user!.id])];
    const googleEvents = await prisma.googleCalendarEvent.findMany({
      where: {
        userId: { in: googleUserIds },
        source: { selected: true },
        ...(linkedGoogleIds.length ? { googleEventId: { notIn: linkedGoogleIds } } : {}),
        startAt: { lt: new Date(range.end) },
        OR: [
          { endAt: { gt: new Date(range.start) } },
          { endAt: null, startAt: { gte: new Date(range.start) } },
        ],
      },
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        startAt: true,
        endAt: true,
        isAllDay: true,
        timeZone: true,
        htmlLink: true,
        user: { select: profileSelect },
        source: {
          select: {
            id: true,
            summary: true,
            backgroundColor: true,
            foregroundColor: true,
            accessRole: true,
          },
        },
        application: {
          select: {
            id: true,
            companyName: true,
            extractedCompanyName: true,
            jobTitle: true,
            extractedJobTitle: true,
            jobDescription: true,
            jobUrl: true,
          },
        },
      },
      orderBy: { startAt: "asc" },
    });

    res.json({
      events: [
        ...events.map((event) => ({
          ...applicationEventToCalendarEvent(event, {
            id: event.application.id,
            companyName: event.application.companyName || event.application.extractedCompanyName,
            jobTitle: event.application.jobTitle || event.application.extractedJobTitle,
            jobDescription: event.application.jobDescription,
            jobUrl: event.application.jobUrl,
          }),
          owner: event.application.user,
          writable: event.userId === req.user!.id || req.user!.role === "admin",
        })),
        ...googleEvents.map((event) => {
          const companyName = event.application?.companyName || event.application?.extractedCompanyName || "";
          const jobTitle = event.application?.jobTitle || event.application?.extractedJobTitle || "";
          const writable = event.user.id === req.user!.id && (event.source.accessRole === "owner" || event.source.accessRole === "writer");
          return {
            id: event.id,
            source: "google" as const,
            title: event.title,
            roundType: "OTHER" as const,
            outcome: "PENDING" as const,
            startAt: event.startAt.toISOString(),
            endAt: event.endAt?.toISOString() ?? null,
            isAllDay: event.isAllDay,
            timeZone: event.timeZone,
            location: event.location,
            notes: event.description || null,
            applicationId: event.application?.id || null,
            applicationLabel: [companyName, jobTitle].filter(Boolean).join(" — "),
            companyName,
            jobTitle,
            jobDescription: clip(event.application?.jobDescription),
            jobUrl: event.application?.jobUrl || "",
            color: event.source.backgroundColor,
            textColor: event.source.foregroundColor,
            calendarId: event.source.id,
            calendarName: event.source.summary,
            htmlLink: event.htmlLink,
            writable,
            owner: event.user,
          };
        }),
      ],
    });
  } catch (error) {
    next(error);
  }
});

calendarRouter.post("/calendar/events", requireAuth, async (req, res, next) => {
  try {
    const input = calendarEventInputSchema.parse(req.body);
    const event = await createApplicationEvent(
      req.user!,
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
    await pushApplicationEventToGoogle(event.id).catch((error) => {
      console.error("Google Calendar sync failed:", error);
    });
    res.status(201).json({ applicationEventId: event.id });
  } catch (error) {
    next(error);
  }
});
