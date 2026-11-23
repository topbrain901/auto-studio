import { describe, expect, it } from "vitest";
import { appliedCompanyNames, partitionJobsByAppliedCompany, type AppliedCompanyHistory } from "./scrapedJobFilter.js";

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

function history(overrides: Partial<AppliedCompanyHistory>): AppliedCompanyHistory {
  return {
    companyName: "",
    extractedCompanyName: "",
    status: "APPLIED",
    ...overrides,
  };
}

describe("partitionJobsByAppliedCompany", () => {
  it("removes every role at a company already in application history", () => {
    const companyJobs = [
      jobs[0]!,
      {
        ...jobs[0]!,
        jobTitle: "Product Manager",
        jobUrl: "https://jobs.acme.test/product",
        jobrightId: "jr-acme-2",
      },
    ];
    const result = partitionJobsByAppliedCompany(companyJobs, [
      history({ companyName: "Acme" }),
    ]);

    expect(result.appliedJobs.map((job) => job.jobrightId)).toEqual(["jr-1", "jr-acme-2"]);
    expect(result.remainingJobs).toEqual([]);
  });

  it("uses extracted company names from database history", () => {
    const result = partitionJobsByAppliedCompany(jobs, [
      history({ extractedCompanyName: "Acme" }),
    ]);

    expect(result.appliedJobs.map((job) => job.jobrightId)).toEqual(["jr-1"]);
    expect(result.remainingJobs.map((job) => job.jobrightId)).toEqual(["jr-2", "jr-3"]);
  });

  it("does not treat a tailored resume as applied history", () => {
    const result = partitionJobsByAppliedCompany(jobs, [
      history({ companyName: "Acme", status: "TAILORED" }),
    ]);

    expect(result.appliedJobs).toEqual([]);
    expect(result.remainingJobs).toHaveLength(3);
  });

  it("avoids company substring false positives", () => {
    const result = partitionJobsByAppliedCompany(jobs, [
      history({ extractedCompanyName: "Meta" }),
    ]);

    expect(result.appliedJobs).toEqual([]);
    expect(result.remainingJobs).toHaveLength(3);
  });

  it("matches common Jobright company variants without fuzzy substrings", () => {
    const variantJobs = [
      { ...jobs[0]!, companyName: "Ramp.com", jobrightId: "variant-1" },
      { ...jobs[0]!, companyName: "Johnson & Johnson Careers", jobrightId: "variant-2" },
      { ...jobs[0]!, companyName: "Acme (formerly Beta Labs)", jobrightId: "variant-3" },
      { ...jobs[0]!, companyName: "Metabase", jobrightId: "variant-4" },
    ];

    const result = partitionJobsByAppliedCompany(variantJobs, [
      history({ companyName: "Ramp" }),
      history({ companyName: "Johnson and Johnson" }),
      history({ companyName: "Beta Labs" }),
      history({ companyName: "Meta" }),
    ]);

    expect(result.appliedJobs.map((job) => job.jobrightId)).toEqual([
      "variant-1",
      "variant-2",
      "variant-3",
    ]);
    expect(result.remainingJobs.map((job) => job.jobrightId)).toEqual(["variant-4"]);
  });
});

describe("appliedCompanyNames", () => {
  it("returns each applied spelling once and leaves tailored companies out", () => {
    expect(appliedCompanyNames([
      history({ companyName: "Acme, Inc.", extractedCompanyName: "Acme" }),
      history({ companyName: "acme", extractedCompanyName: "" }),
      history({ companyName: "  ", extractedCompanyName: "Beta Labs" }),
      history({ companyName: "Tailored Co", status: "TAILORED" }),
    ])).toEqual(["Acme", "Acme, Inc.", "Beta Labs"]);
  });
});
