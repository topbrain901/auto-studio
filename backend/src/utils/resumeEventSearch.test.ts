import { describe, expect, it } from "vitest";
import {
  buildTermMatchSql,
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
