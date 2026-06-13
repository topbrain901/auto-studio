import { Router } from "express";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@rorex/shared";
import { prisma } from "../db.js";
import { requireAuth } from "../auth/middleware.js";
import { resumeEventDtoSelect, toResumeEventDto } from "../utils/resumeEvent.js";

export const dashboardRouter = Router();

dashboardRouter.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const startOfWeek = new Date();
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    startOfWeek.setHours(0, 0, 0, 0);

    const [totalEvents, eventsThisWeek, withRecruiterPhone, statusRows, recentEvents, topCompanies, topTitles, weeklyRows] =
      await Promise.all([
        prisma.tailoredResumeEvent.count({ where: { userId } }),
        prisma.tailoredResumeEvent.count({ where: { userId, createdAt: { gte: startOfWeek } } }),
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

    res.json({
      totalEvents,
      eventsThisWeek,
      withRecruiterPhone,
      statusCounts,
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
