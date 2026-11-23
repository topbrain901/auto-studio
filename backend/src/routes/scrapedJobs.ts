import { Router } from "express";
import {
  APPLIED_APPLICATION_STATUSES,
  filterAppliedJobsSchema,
} from "@rorex/shared";
import { requireExtensionAuth } from "../auth/middleware.js";
import { prisma } from "../db.js";
import { appliedCompanyNames, partitionJobsByAppliedCompany } from "../utils/scrapedJobFilter.js";

export const scrapedJobsRouter = Router();

scrapedJobsRouter.get("/applied-companies", requireExtensionAuth, async (req, res, next) => {
  try {
    const appliedHistory = await prisma.tailoredResumeEvent.findMany({
      where: {
        userId: req.user!.id,
        status: { in: [...APPLIED_APPLICATION_STATUSES] },
      },
      select: {
        companyName: true,
        extractedCompanyName: true,
        status: true,
      },
    });
    res.json({ companies: appliedCompanyNames(appliedHistory) });
  } catch (error) {
    next(error);
  }
});

scrapedJobsRouter.post("/filter-applied", requireExtensionAuth, async (req, res, next) => {
  try {
    const { jobs } = filterAppliedJobsSchema.parse(req.body);
    const appliedHistory = await prisma.tailoredResumeEvent.findMany({
      where: {
        userId: req.user!.id,
        status: { in: [...APPLIED_APPLICATION_STATUSES] },
      },
      select: {
        companyName: true,
        extractedCompanyName: true,
        status: true,
      },
    });

    const { remainingJobs, appliedJobs } = partitionJobsByAppliedCompany(jobs, appliedHistory);

    res.json({
      receivedCount: jobs.length,
      removedCount: appliedJobs.length,
      remainingCount: remainingJobs.length,
      remainingJobs,
      appliedJobs,
    });
  } catch (error) {
    next(error);
  }
});
