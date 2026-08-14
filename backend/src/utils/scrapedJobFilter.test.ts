import { describe, expect, it } from "vitest";
import { partitionJobsByAppliedCompany } from "./scrapedJobFilter.js";

const jobs = [
  {
    companyName: "Acme, Inc.",
    jobTitle: "Backend Engineer",
    jobUrl: "https://jobs.acme.test/backend",
    jobDescription: "Build backend services.",
    postedTime: "2 hours ago",
    postedAgeHours: 2,
    jobrightId: "jr-1",
  },
  {
    companyName: "Metabase",
    jobTitle: "Frontend Engineer",
    jobUrl: "https://jobs.metabase.test/frontend",
    jobDescription: "Build frontend applications.",
    postedTime: "5 hours ago",
    postedAgeHours: 5,
    jobrightId: "jr-2",
  },
  {
    companyName: "",
    jobTitle: "Unknown role",
    jobUrl: "https://jobs.example.test/unknown",
    jobDescription: "",
    postedTime: "",
    postedAgeHours: null,
    jobrightId: "jr-3",
  },
];

describe("partitionJobsByAppliedCompany", () => {
  it("removes jobs whose normalized company exactly matches application history", () => {
    const result = partitionJobsByAppliedCompany(jobs, [
      { companyName: "Acme", extractedCompanyName: "" },
    ]);

    expect(result.appliedJobs.map((job) => job.jobrightId)).toEqual(["jr-1"]);
    expect(result.remainingJobs.map((job) => job.jobrightId)).toEqual(["jr-2", "jr-3"]);
  });

  it("checks extracted company names and avoids substring false positives", () => {
    const result = partitionJobsByAppliedCompany(jobs, [
      { companyName: "", extractedCompanyName: "Meta" },
    ]);

    expect(result.appliedJobs).toEqual([]);
    expect(result.remainingJobs).toHaveLength(3);
  });
});
