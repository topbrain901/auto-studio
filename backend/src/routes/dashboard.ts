import { Router } from "express";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@rorex/shared";
import { prisma } from "../db.js";
import { requireAuth } from "../auth/middleware.js";
import { resumeEventDtoSelect, toResumeEventDto } from "../utils/resumeEvent.js";

export const dashboardRouter = Router();

dashboardRouter.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    startOfWeek.setHours(0, 0, 0, 0);
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    // Inclusive 14-day window (13 days back through today) for the daily chart.
    const DAILY_WINDOW_DAYS = 14;
    const startOfDailyWindow = new Date(startOfDay);
    startOfDailyWindow.setDate(startOfDailyWindow.getDate() - (DAILY_WINDOW_DAYS - 1));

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
      dailyRows,
      weeklyRows,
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
        prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
          SELECT date_trunc('day', "createdAt") AS day, COUNT(*) AS count
          FROM "TailoredResumeEvent"
          WHERE "userId" = ${userId}
            AND "createdAt" >= ${startOfDailyWindow}
          GROUP BY day
          ORDER BY day
        `,
        prisma.$queryRaw<Array<{ week: Date; count: bigint }>>`
          SELECT date_trunc('week', "createdAt") AS week, COUNT(*) AS count
          FROM "TailoredResumeEvent"
          WHERE "userId" = ${userId}
          GROUP BY week
          ORDER BY week DESC
          LIMIT 8
        `,
      ]);

    const statusCounts = Object.fromEntries(APPLICATION_STATUSES.map((status) => [status, 0])) as Record<
      ApplicationStatus,
      number
    >;
    for (const row of statusRows) statusCounts[row.status] = row._count._all;

    // Zero-fill the daily window so the chart has one bar per day, even for
    // days with no activity. Keys are the calendar day as stored (UTC).
    const dailyCountByKey = new Map(
      dailyRows.map((row) => [row.day.toISOString().slice(0, 10), Number(row.count)]),
    );
    const dailyActivity = Array.from({ length: DAILY_WINDOW_DAYS }, (_, i) => {
      const day = new Date(startOfDailyWindow);
      day.setDate(day.getDate() + i);
      const key = day.toISOString().slice(0, 10);
      return { day: key, count: dailyCountByKey.get(key) ?? 0 };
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
      weeklyActivity: weeklyRows.reverse().map((row) => ({
        week: row.week.toISOString().slice(0, 10),
        count: Number(row.count),
      })),
    });
  } catch (error) {
    next(error);
  }
});
