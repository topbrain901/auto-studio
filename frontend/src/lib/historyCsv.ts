import type { ResumeEventDto } from "@rorex/shared";

type HistoryRow = Pick<ResumeEventDto,
  "jobTitle" | "extractedJobTitle" | "companyName" | "extractedCompanyName" | "jobUrl" | "appliedAt"
>;

function csvCell(value: string) {
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function appliedDate(value: HistoryRow["appliedAt"]) {
  if (!value) return "";
  const date = new Date(value);
  return [date.getDate(), date.getMonth() + 1].map(n => String(n).padStart(2, "0")).join("/");
}

export async function historyCsv(loadPage: (page: number) => Promise<{ events: HistoryRow[]; totalPages: number }>) {
  const lines = ["title,company,url,applied date"];
  for (let page = 1; ; page++) {
    const { events, totalPages } = await loadPage(page);
    for (const event of events) {
      lines.push([
        event.jobTitle || event.extractedJobTitle || "",
        event.companyName || event.extractedCompanyName || "",
        event.jobUrl || "",
        appliedDate(event.appliedAt),
      ].map(csvCell).join(","));
    }
    if (page >= totalPages || !events.length) break;
  }
  return lines.join("\r\n") + "\r\n";
}
