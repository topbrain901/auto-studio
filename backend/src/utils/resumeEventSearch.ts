import { Prisma } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";

export function splitSearchTerms(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  return value.trim().split(/\s+/).filter(Boolean);
}

export function normalizeSearchToken(term: string): string {
  return term.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function escapeIlikePattern(value: string) {
  return value.replace(/[%_\\]/g, "\\$&");
}

export function ilikePattern(token: string) {
  return `%${escapeIlikePattern(token)}%`;
}

export function normalizedLikePattern(term: string) {
  const normalized = normalizeSearchToken(term);
  return normalized ? `%${normalized}%` : null;
}

export function documentSearchBlobSql() {
  return Prisma.sql`regexp_replace(lower(concat_ws(' ',
    "companyName", "jobTitle", "jobDescription",
    "recruiterPhone", coalesce("recruiterName", ''), coalesce("recruiterEmail", ''),
    "resumeFilename", "extractedCompanyName", "extractedJobTitle",
    coalesce("notes", ''), "jobUrl",
    coalesce(array_to_string(keywords, ' '), '')
  )), '[^a-z0-9]+', '', 'g')`;
}

export function companySearchBlobSql() {
  return Prisma.sql`regexp_replace(lower(concat_ws(' ', "companyName", "extractedCompanyName")), '[^a-z0-9]+', '', 'g')`;
}

export function titleSearchBlobSql() {
  return Prisma.sql`regexp_replace(lower(concat_ws(' ', "jobTitle", "extractedJobTitle")), '[^a-z0-9]+', '', 'g')`;
}

export function buildTermMatchSql(rawTerm: string, blobSql: PrismaTypes.Sql, includePhone = false) {
  const pattern = normalizedLikePattern(rawTerm);
  if (!pattern) return null;

  const parts: PrismaTypes.Sql[] = [Prisma.sql`${blobSql} LIKE ${pattern}`];
  if (includePhone) {
    const digits = rawTerm.replace(/\D/g, "");
    if (digits.length >= 4) {
      parts.push(Prisma.sql`regexp_replace("recruiterPhone", '[^0-9]', '', 'g') LIKE ${`%${digits}%`}`);
    }
    parts.push(Prisma.sql`EXISTS (
      SELECT 1 FROM unnest(keywords) AS keyword
      WHERE regexp_replace(lower(keyword), '[^a-z0-9]+', '', 'g') LIKE ${pattern}
    )`);
  }

  return parts.length === 1 ? parts[0] : Prisma.sql`(${Prisma.join(parts, " OR ")})`;
}

export type ResumeEventSearchIds = {
  q: string[] | null;
  company: string[] | null;
  title: string[] | null;
  jobUrl: string[] | null;
  keyword: string[] | null;
};

function nextUtcDay(value: string) {
  const date = new Date(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

export function buildWhereWithSearchIds(
  userIds: string | string[],
  query: {
    q?: string;
    company?: string;
    title?: string;
    jobUrl?: string;
    keyword?: string;
    sourceEvent?: string;
    status?: string;
    hasPhone?: boolean;
    dateFrom?: string;
    dateTo?: string;
  },
  searchIds: ResumeEventSearchIds,
): PrismaTypes.TailoredResumeEventWhereInput {
  const where: PrismaTypes.TailoredResumeEventWhereInput = {
    userId: Array.isArray(userIds) ? { in: userIds } : userIds,
  };
  const and: PrismaTypes.TailoredResumeEventWhereInput[] = [];

  if (splitSearchTerms(query.q).length) {
    and.push({ id: { in: searchIds.q ?? [] } });
  }

  if (query.status) and.push({ status: query.status as PrismaTypes.TailoredResumeEventWhereInput["status"] });
  if (query.sourceEvent) and.push({ sourceEvent: query.sourceEvent });

  if (splitSearchTerms(query.company).length) {
    and.push({ id: { in: searchIds.company ?? [] } });
  }

  if (splitSearchTerms(query.title).length) {
    and.push({ id: { in: searchIds.title ?? [] } });
  }

  if (splitSearchTerms(query.jobUrl).length) {
    and.push({ id: { in: searchIds.jobUrl ?? [] } });
  }

  if (splitSearchTerms(query.keyword).length) {
    and.push({ id: { in: searchIds.keyword ?? [] } });
  }

  if (query.hasPhone === true) and.push({ recruiterPhone: { not: "" } });
  if (query.hasPhone === false) and.push({ recruiterPhone: "" });

  if (query.dateFrom || query.dateTo) {
    and.push({
      createdAt: {
        gte: query.dateFrom ? new Date(query.dateFrom) : undefined,
        lt: query.dateTo ? nextUtcDay(query.dateTo) : undefined,
      },
    });
  }

  if (and.length) where.AND = and;
  return where;
}
