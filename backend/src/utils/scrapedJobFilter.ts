import { normalizeCompanyIdentityKey, type ScrapedJob } from "@rorex/shared";

export type AppliedCompanyNames = {
  companyName: string;
  extractedCompanyName: string;
};

export function partitionJobsByAppliedCompany(
  jobs: ScrapedJob[],
  appliedCompanies: AppliedCompanyNames[],
) {
  const appliedCompanyKeys = new Set<string>();

  for (const company of appliedCompanies) {
    const primaryKey = normalizeCompanyIdentityKey(company.companyName);
    const extractedKey = normalizeCompanyIdentityKey(company.extractedCompanyName);
    if (primaryKey) appliedCompanyKeys.add(primaryKey);
    if (extractedKey) appliedCompanyKeys.add(extractedKey);
  }

  const remainingJobs: ScrapedJob[] = [];
  const appliedJobs: ScrapedJob[] = [];

  for (const job of jobs) {
    const companyKey = normalizeCompanyIdentityKey(job.companyName);
    if (companyKey && appliedCompanyKeys.has(companyKey)) {
      appliedJobs.push(job);
    } else {
      remainingJobs.push(job);
    }
  }

  return {
    remainingJobs,
    appliedJobs,
    appliedCompanyKeys: [...appliedCompanyKeys],
  };
}
