import { expect, it } from "vitest";
import { historyCsv } from "./historyCsv";

it("exports all pages with local dd/mm dates and escaped spreadsheet cells", async () => {
  const row = {
    jobTitle: "", extractedJobTitle: 'Lead, "Web"',
    companyName: "A\nB", extractedCompanyName: "",
    jobUrl: "https://example.com", appliedAt: null,
  };
  const csv = await historyCsv(async page => ({
    totalPages: 2,
    events: [page === 1 ? { ...row, appliedAt: new Date(2026, 2, 7).toISOString() }
      : { ...row, jobTitle: "=1+1", companyName: "C" }],
  }));
  expect(csv).toBe([
    "title,company,url,applied date",
    '"Lead, ""Web""","A\nB","https://example.com","07/03"',
    '"\'=1+1","C","https://example.com",""',
    "",
  ].join("\r\n"));
});

