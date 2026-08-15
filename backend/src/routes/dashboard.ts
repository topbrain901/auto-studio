import { Router } from "express";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@rorex/shared";
import { prisma } from "../db.js";
import { requireAuth } from "../auth/middleware.js";
import { resumeEventDtoSelect, toResumeEventDto } from "../utils/resumeEvent.js";

export const dashboardRouter = Router();

dashboardRouter.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const now = new Date();
    const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startOfWeek = new Date(startOfDay);
    startOfWeek.setUTCDate(startOfWeek.getUTCDate() - startOfWeek.getUTCDay());
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    // Inclusive 14-day window (13 days back through today) for the daily chart.
    const DAILY_WINDOW_DAYS = 14;
    const startOfDailyWindow = new Date(startOfDay);
    startOfDailyWindow.setUTCDate(startOfDailyWindow.getUTCDate() - (DAILY_WINDOW_DAYS - 1));
    const WEEKLY_WINDOW_WEEKS = 5;
    const startOfWeeklyWindow = new Date(startOfWeek);
    startOfWeeklyWindow.setUTCDate(startOfWeeklyWindow.getUTCDate() - (WEEKLY_WINDOW_WEEKS - 1) * 7);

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
      const dayKey = event.createdAt.toISOString().slice(0, 10);
      dailyCountByKey.set(dayKey, (dailyCountByKey.get(dayKey) ?? 0) + 1);

      const week = new Date(Date.UTC(
        event.createdAt.getUTCFullYear(),
        event.createdAt.getUTCMonth(),
        event.createdAt.getUTCDate(),
      ));
      week.setUTCDate(week.getUTCDate() - week.getUTCDay());
      const weekKey = week.toISOString().slice(0, 10);
      weeklyCountByKey.set(weekKey, (weeklyCountByKey.get(weekKey) ?? 0) + 1);
    }

    // Zero-fill both ranges so the chart remains stable during quiet periods.
    const dailyActivity = Array.from({ length: DAILY_WINDOW_DAYS }, (_, i) => {
      const day = new Date(startOfDailyWindow);
      day.setUTCDate(day.getUTCDate() + i);
      const key = day.toISOString().slice(0, 10);
      return { day: key, count: dailyCountByKey.get(key) ?? 0 };
    });
    const weeklyActivity = Array.from({ length: WEEKLY_WINDOW_WEEKS }, (_, i) => {
      const week = new Date(startOfWeeklyWindow);
      week.setUTCDate(week.getUTCDate() + i * 7);
      const key = week.toISOString().slice(0, 10);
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
