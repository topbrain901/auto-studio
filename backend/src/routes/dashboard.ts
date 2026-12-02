import { Router } from "express";
import {
  APPLICATION_STATUSES,
  profileSelectionQuerySchema,
  type ApplicationStatus,
} from "@rorex/shared";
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
import { resolveProfileScope } from "../utils/profileScope.js";

export const dashboardRouter = Router();
const DASHBOARD_TIME_ZONE = "America/New_York";
const TOP_LIST_LIMIT = 10;

type StatusGroup = {
  status: ApplicationStatus;
  _count: { _all: number };
  _max: { createdAt: Date | null };
};

function rankStatusGroups<T extends StatusGroup>(rows: T[], labelOf: (row: T) => string) {
  const buckets = new Map<
    string,
    {
      count: number;
      lastActivityAt: Date | null;
      statusCounts: Partial<Record<ApplicationStatus, number>>;
    }
  >();

  for (const row of rows) {
    const label = labelOf(row).trim();
    if (!label) continue;
    const bucket = buckets.get(label) ?? {
      count: 0,
      lastActivityAt: null,
      statusCounts: {},
    };
    bucket.count += row._count._all;
    bucket.statusCounts[row.status] = (bucket.statusCounts[row.status] ?? 0) + row._count._all;
    const seenAt = row._max.createdAt;
    if (seenAt && (!bucket.lastActivityAt || seenAt > bucket.lastActivityAt)) {
      bucket.lastActivityAt = seenAt;
    }
    buckets.set(label, bucket);
  }

  const ranked = [...buckets.entries()].sort(
    (left, right) => right[1].count - left[1].count || left[0].localeCompare(right[0]),
  );

  return {
    total: ranked.length,
    rows: ranked.slice(0, TOP_LIST_LIMIT).map(([label, bucket]) => ({
      label,
      count: bucket.count,
      lastActivityAt: bucket.lastActivityAt?.toISOString() ?? "",
      statusCounts: bucket.statusCounts,
    })),
  };
}

dashboardRouter.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const query = profileSelectionQuerySchema.parse(req.query);
    const { ids: userIds } = await resolveProfileScope(query.profileIds, req.user!);
    const scope = { userId: { in: userIds } };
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
      companyGroups,
      titleGroups,
      activityEvents,
    ] =
      await Promise.all([
        prisma.tailoredResumeEvent.count({ where: scope }),
        prisma.tailoredResumeEvent.count({ where: { ...scope, createdAt: { gte: startOfDay } } }),
        prisma.tailoredResumeEvent.count({ where: { ...scope, createdAt: { gte: startOfWeek } } }),
        prisma.tailoredResumeEvent.count({ where: { ...scope, createdAt: { gte: startOfMonth } } }),
        prisma.tailoredResumeEvent.count({ where: { ...scope, recruiterPhone: { not: "" } } }),
        prisma.tailoredResumeEvent.groupBy({
          by: ["status"],
          where: scope,
          _count: { _all: true },
        }),
        prisma.tailoredResumeEvent.findMany({
          where: scope,
          orderBy: { createdAt: "desc" },
          take: 8,
          select: resumeEventDtoSelect,
        }),
        prisma.tailoredResumeEvent.groupBy({
          by: ["companyName", "status"],
          where: { ...scope, companyName: { not: "" } },
          _count: { _all: true },
          _max: { createdAt: true },
        }),
        prisma.tailoredResumeEvent.groupBy({
          by: ["jobTitle", "status"],
          where: { ...scope, jobTitle: { not: "" } },
          _count: { _all: true },
          _max: { createdAt: true },
        }),
        // Use Prisma instead of unqualified raw SQL so activity reads from the
        // same configured PostgreSQL schema as the rest of the dashboard.
        prisma.tailoredResumeEvent.findMany({
          where: { ...scope, createdAt: { gte: startOfWeeklyWindow } },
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
    const companies = rankStatusGroups(companyGroups, (row) => row.companyName);
    const titles = rankStatusGroups(titleGroups, (row) => row.jobTitle);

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
      distinctCompanies: companies.total,
      distinctTitles: titles.total,
      topCompanies: companies.rows.map((row) => ({
        companyName: row.label,
        count: row.count,
        lastActivityAt: row.lastActivityAt,
        statusCounts: row.statusCounts,
      })),
      topTitles: titles.rows.map((row) => ({
        jobTitle: row.label,
        count: row.count,
        lastActivityAt: row.lastActivityAt,
        statusCounts: row.statusCounts,
      })),
      weeklyActivity,
    });
  } catch (error) {
    next(error);
  }
});
