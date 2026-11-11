import { describe, expect, it } from "vitest";
import {
  buildTermMatchSql,
  buildWhereWithSearchIds,
  companySearchBlobSql,
  documentSearchBlobSql,
  ilikePattern,
  normalizeSearchToken,
  splitSearchTerms,
} from "./resumeEventSearch.js";

describe("splitSearchTerms", () => {
  it("splits on whitespace and drops empty segments", () => {
    expect(splitSearchTerms("  zayo   llc  ")).toEqual(["zayo", "llc"]);
    expect(splitSearchTerms("")).toEqual([]);
    expect(splitSearchTerms("   ")).toEqual([]);
  });
});

describe("normalizeSearchToken", () => {
  it("lowercases and strips punctuation for fuzzy matching", () => {
    expect(normalizeSearchToken("Zayo")).toBe("zayo");
    expect(normalizeSearchToken("L.L.C.")).toBe("llc");
    expect(normalizeSearchToken("Group,")).toBe("group");
  });
});

describe("ilikePattern", () => {
  it("wraps tokens and escapes ILIKE wildcards", () => {
    expect(ilikePattern("go")).toBe("%go%");
    expect(ilikePattern("100%")).toBe("%100\\%%");
    expect(ilikePattern("a_b")).toBe("%a\\_b%");
  });
});

describe("search sql helpers", () => {
  it("builds blob and term match helpers", () => {
    expect(documentSearchBlobSql().strings.join(" ")).toContain("companyName");
    expect(companySearchBlobSql().strings.join(" ")).toContain("extractedCompanyName");
    expect(buildTermMatchSql("zayo", companySearchBlobSql())).toBeTruthy();
    expect(buildTermMatchSql("   ", companySearchBlobSql())).toBeNull();
  });
});

describe("buildWhereWithSearchIds", () => {
  it("includes the full selected end date", () => {
    const where = buildWhereWithSearchIds(
      "user-1",
      { dateFrom: "2026-08-01", dateTo: "2026-08-15" },
      { q: null, company: null, title: null, jobUrl: null, keyword: null },
    );

    expect(where.AND).toContainEqual({
      createdAt: {
        gte: new Date("2026-08-01"),
        lt: new Date("2026-08-16"),
      },
    });
  });

  it("applies job URL search results", () => {
    const where = buildWhereWithSearchIds(
      "user-1",
      { jobUrl: "linkedin engineer" },
      { q: null, company: null, title: null, jobUrl: ["event-1"], keyword: null },
    );

    expect(where.AND).toContainEqual({ id: { in: ["event-1"] } });
  });

  it("applies an exact source event filter", () => {
    const where = buildWhereWithSearchIds(
      "user-1",
      { sourceEvent: "cgg_autobid_submitted" },
      { q: null, company: null, title: null, jobUrl: null, keyword: null },
    );

    expect(where.AND).toContainEqual({ sourceEvent: "cgg_autobid_submitted" });
  });
});
