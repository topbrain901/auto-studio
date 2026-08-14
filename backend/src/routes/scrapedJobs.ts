import { Router } from "express";
import { filterAppliedJobsSchema } from "@rorex/shared";
import { requireExtensionAuth } from "../auth/middleware.js";
import { prisma } from "../db.js";
import { partitionJobsByAppliedCompany } from "../utils/scrapedJobFilter.js";

export const scrapedJobsRouter = Router();

scrapedJobsRouter.post("/filter-applied", requireExtensionAuth, async (req, res, next) => {
  try {
    const { jobs } = filterAppliedJobsSchema.parse(req.body);
    const appliedCompanies = await prisma.tailoredResumeEvent.findMany({
      where: { userId: req.user!.id },
      select: {
        companyName: true,
        extractedCompanyName: true,
      },
    });

    const { remainingJobs, appliedJobs } = partitionJobsByAppliedCompany(jobs, appliedCompanies);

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
