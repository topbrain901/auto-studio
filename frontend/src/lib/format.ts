import type { ProfileSummary, ResumeEventDto } from "@rorex/shared";

export const CGG_SOURCE = "cgg_autobid_submitted";

export function isCggAutobid(event: Pick<ResumeEventDto, "sourceEvent">) {
  return event.sourceEvent === CGG_SOURCE;
}

export function profileLabel(profile: Pick<ProfileSummary, "displayName" | "email">) {
  return profile.displayName || profile.email;
}

export function companyOf(event: { companyName?: string | null; extractedCompanyName?: string | null }) {
  return event.companyName || event.extractedCompanyName || "Unknown company";
}

export function titleOf(event: { jobTitle?: string | null; extractedJobTitle?: string | null }) {
  return event.jobTitle || event.extractedJobTitle || "Unknown role";
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Outlook-style: time for today, weekday for this week, otherwise a short date. */
export function formatListDate(value: string) {
  const date = new Date(value);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfToday - startOfDate) / 86_400_000);
  if (days === 0) return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatRelativeDate(value: string) {
  const date = new Date(value);
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfToday - startOfDate) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatBytes(value: number | null) {
  if (!value) return "File";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatEnum(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export function resumeFileTypeLabel(event: Pick<ResumeEventDto, "resumeFilename" | "resumeMimeType">) {
  return event.resumeMimeType === "application/pdf" || /\.pdf$/i.test(event.resumeFilename) ? "PDF" : "DOCX";
}

export function jobBoardLabel(jobUrl: string) {
  if (!jobUrl) return "";
  try {
    const host = new URL(jobUrl).hostname.replace(/^www\./, "").toLowerCase();
    if (host.includes("greenhouse")) return "Greenhouse";
    if (host.includes("lever.co")) return "Lever";
    if (host.includes("ashbyhq")) return "Ashby";
    if (host.includes("myworkdayjobs") || host.includes("workday")) return "Workday";
    if (host.includes("workable")) return "Workable";
    if (host.includes("smartrecruiters")) return "SmartRecruiters";
    if (host.includes("icims")) return "iCIMS";
    if (host.includes("jobvite")) return "Jobvite";
    const name = host.split(".")[0] || host;
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return "";
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 0);
}

export function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}
