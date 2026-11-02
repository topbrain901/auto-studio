import { Router } from "express";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@rorex/shared";
import { prisma } from "../db.js";
import { requireAuth } from "../auth/middleware.js";
import { resumeEventDtoSelect, toResumeEventDto } from "../utils/resumeEvent.js";
import {
  addDaysToDateKey,
  dateKeyInTimeZone,
  startOfMonthDateKey,
  startOfWeekDateKey,
  zonedStartOfDay,
} from "../utils/timeZone.js";

export const dashboardRouter = Router();
const DASHBOARD_TIME_ZONE = "America/New_York";

dashboardRouter.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const todayKey = dateKeyInTimeZone(now, DASHBOARD_TIME_ZONE);
    const startOfWeekKey = startOfWeekDateKey(todayKey);
    const startOfDay = zonedStartOfDay(todayKey, DASHBOARD_TIME_ZONE);
    const startOfWeek = zonedStartOfDay(startOfWeekKey, DASHBOARD_TIME_ZONE);
    const startOfMonth = zonedStartOfDay(startOfMonthDateKey(todayKey), DASHBOARD_TIME_ZONE);
    // Inclusive 30-day window (29 days back through today) for the daily chart.
    const DAILY_WINDOW_DAYS = 30;
    const startOfDailyWindowKey = addDaysToDateKey(todayKey, -(DAILY_WINDOW_DAYS - 1));
    // A rolling quarter gives enough history to reveal trends without making
    // each weekly bar too narrow to read on the dashboard.
    const WEEKLY_WINDOW_WEEKS = 12;
    const startOfWeeklyWindowKey = addDaysToDateKey(startOfWeekKey, -(WEEKLY_WINDOW_WEEKS - 1) * 7);
    const startOfWeeklyWindow = zonedStartOfDay(startOfWeeklyWindowKey, DASHBOARD_TIME_ZONE);

    const [
      totalEvents,
      eventsToday,
      eventsThisWeek,
      eventsThisMonth,
      withRecruiterPhone,
      statusRows,
      recentEvents,
      topCompanies,
      topTitles,
      activityEvents,
    ] =
      await Promise.all([
        prisma.tailoredResumeEvent.count({ where: { userId } }),
        prisma.tailoredResumeEvent.count({ where: { userId, createdAt: { gte: startOfDay } } }),
        prisma.tailoredResumeEvent.count({ where: { userId, createdAt: { gte: startOfWeek } } }),
        prisma.tailoredResumeEvent.count({ where: { userId, createdAt: { gte: startOfMonth } } }),
        prisma.tailoredResumeEvent.count({ where: { userId, recruiterPhone: { not: "" } } }),
        prisma.tailoredResumeEvent.groupBy({
          by: ["status"],
          where: { userId },
          _count: { _all: true },
        }),
        prisma.tailoredResumeEvent.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: resumeEventDtoSelect,
        }),
        prisma.tailoredResumeEvent.groupBy({
          by: ["companyName"],
          where: { userId, companyName: { not: "" } },
          _count: { companyName: true },
          orderBy: { _count: { companyName: "desc" } },
          take: 8,
        }),
        prisma.tailoredResumeEvent.groupBy({
          by: ["jobTitle"],
          where: { userId, jobTitle: { not: "" } },
          _count: { jobTitle: true },
          orderBy: { _count: { jobTitle: "desc" } },
          take: 8,
        }),
        // Use Prisma instead of unqualified raw SQL so activity reads from the
        // same configured PostgreSQL schema as the rest of the dashboard.
        prisma.tailoredResumeEvent.findMany({
          where: { userId, createdAt: { gte: startOfWeeklyWindow } },
          select: { createdAt: true },
        }),
      ]);

    const statusCounts = Object.fromEntries(APPLICATION_STATUSES.map((status) => [status, 0])) as Record<
      ApplicationStatus,
      number
    >;
    for (const row of statusRows) statusCounts[row.status] = row._count._all;

    const dailyCountByKey = new Map<string, number>();
    const weeklyCountByKey = new Map<string, number>();
    for (const event of activityEvents) {
      const dayKey = dateKeyInTimeZone(event.createdAt, DASHBOARD_TIME_ZONE);
      dailyCountByKey.set(dayKey, (dailyCountByKey.get(dayKey) ?? 0) + 1);

      const weekKey = startOfWeekDateKey(dayKey);
      weeklyCountByKey.set(weekKey, (weeklyCountByKey.get(weekKey) ?? 0) + 1);
    }

    // Zero-fill both ranges so the chart remains stable during quiet periods.
    const dailyActivity = Array.from({ length: DAILY_WINDOW_DAYS }, (_, i) => {
      const key = addDaysToDateKey(startOfDailyWindowKey, i);
      return { day: key, count: dailyCountByKey.get(key) ?? 0 };
    });
    const weeklyActivity = Array.from({ length: WEEKLY_WINDOW_WEEKS }, (_, i) => {
      const key = addDaysToDateKey(startOfWeeklyWindowKey, i * 7);
      return { week: key, count: weeklyCountByKey.get(key) ?? 0 };
    });
    const avgPerDay = Math.round((dailyActivity.reduce((sum, row) => sum + row.count, 0) / DAILY_WINDOW_DAYS) * 10) / 10;

    res.json({
      totalEvents,
      eventsToday,
      eventsThisWeek,
      eventsThisMonth,
      avgPerDay,
      withRecruiterPhone,
      statusCounts,
      dailyActivity,
      recentEvents: recentEvents.map(toResumeEventDto),
      topCompanies: topCompanies.map((row) => ({
        companyName: row.companyName,
        count: row._count.companyName,
      })),
      topTitles: topTitles.map((row) => ({
        jobTitle: row.jobTitle,
        count: row._count.jobTitle,
      })),
      weeklyActivity,
    });
  } catch (error) {
    next(error);
  }
});
