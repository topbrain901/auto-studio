import { normalizeCompanyIdentityKey, type ScrapedJob } from "@rorex/shared";

export type AppliedCompanyNames = {
  companyName: string;
  extractedCompanyName: string;
};

function companyIdentityKeys(value: string): Set<string> {
  const keys = new Set<string>();
  const variants = new Set<string>();
  const cleaned = value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/&/g, " and ")
    .trim();

  if (!cleaned) return keys;
  variants.add(cleaned);

  // Job boards sometimes decorate a company with an alias or web suffix.
  // Compare those explicit variants, but avoid general substring matching
  // (for example, "Meta" must not match "Metabase").
  const withoutParentheticals = cleaned.replace(/\s*[\[(][^)\]]*[)\]]\s*/g, " ").trim();
  if (withoutParentheticals) variants.add(withoutParentheticals);

  for (const match of cleaned.matchAll(/[\[(]([^)\]]+)[)\]]/g)) {
    const alias = match[1]!
      .replace(/^(?:formerly|previously|aka|a\/k\/a|dba|doing business as)\s+/i, "")
      .trim();
    if (alias) variants.add(alias);
  }

  for (const part of cleaned.split(/\s+\|\s+|\s+(?:formerly|previously|aka|a\/k\/a|dba|doing business as)\s+/i)) {
    if (part.trim()) variants.add(part.trim());
  }

  for (const variant of [...variants]) {
    const withoutWebSuffix = variant.replace(/\.(?:ai|co|com|io|net|org)\s*$/i, "").trim();
    if (withoutWebSuffix) variants.add(withoutWebSuffix);

    const withoutJobBoardLabel = variant
      .replace(/^(?:careers?|jobs?)\s+(?:at\s+)?/i, "")
      .replace(/\s+(?:careers?|jobs?|hiring)\s*$/i, "")
      .trim();
    if (withoutJobBoardLabel) variants.add(withoutJobBoardLabel);
  }

  for (const variant of variants) {
    const key = normalizeCompanyIdentityKey(variant);
    if (key) keys.add(key);
  }
  return keys;
}

export function partitionJobsByAppliedCompany(
  jobs: ScrapedJob[],
  appliedCompanies: AppliedCompanyNames[],
) {
  const appliedCompanyKeys = new Set<string>();

  for (const company of appliedCompanies) {
    for (const key of companyIdentityKeys(company.companyName)) appliedCompanyKeys.add(key);
    for (const key of companyIdentityKeys(company.extractedCompanyName)) appliedCompanyKeys.add(key);
  }

  const remainingJobs: ScrapedJob[] = [];
  const appliedJobs: ScrapedJob[] = [];

  for (const job of jobs) {
    const matchesAppliedCompany = [...companyIdentityKeys(job.companyName)]
      .some((key) => appliedCompanyKeys.has(key));
    if (matchesAppliedCompany) {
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
