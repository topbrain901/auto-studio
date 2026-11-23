import {
  isAppliedStatus,
  normalizeCompanyIdentityKey,
  type ApplicationStatus,
  type ScrapedJob,
} from "@rorex/shared";

export type AppliedCompanyHistory = {
  companyName: string;
  extractedCompanyName: string;
  status: ApplicationStatus;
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
  appliedHistory: AppliedCompanyHistory[],
) {
  const appliedCompanyKeys = new Set<string>();
  for (const history of appliedHistory) {
    if (!isAppliedStatus(history.status)) continue;
    for (const key of companyIdentityKeys(history.companyName)) appliedCompanyKeys.add(key);
    for (const key of companyIdentityKeys(history.extractedCompanyName)) appliedCompanyKeys.add(key);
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
  };
}

/** Distinct company spellings from applied history, for a one-time sync. */
export function appliedCompanyNames(appliedHistory: AppliedCompanyHistory[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const history of appliedHistory) {
    if (!isAppliedStatus(history.status)) continue;
    for (const value of [history.companyName, history.extractedCompanyName]) {
      const name = String(value ?? "").trim().slice(0, 240);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
  }
  names.sort((left, right) => left.localeCompare(right));
  return names;
}
