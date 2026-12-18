import {
  APPLICATION_STATUSES,
  formatInterviewPack,
  isAppliedStatus,
  type ApplicationStatus,
  type AuthUser,
  type DashboardStatsDto,
  type ManualResumeEventInput,
  type ProfileSummary,
  type ResumeEventDto,
  type ResumeEventQuery,
  type UpdateApplicationInput,
} from "@rorex/shared";
import { FormEvent, lazy, MouseEvent, Suspense, useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { historyCsv } from "../lib/historyCsv";
import {
  api,
  API_URL,
  clearAccessToken,
  logout,
  resumeDownloadFilename,
  type ApplicationEventDto,
} from "@/lib/api";
import { PixelIcon } from "@/components/PixelIcon";
import { BrandLogo } from "@/components/BrandLogo";
import { AccessibleModal } from "@/components/AccessibleModal";
import { CalendarEventModal } from "@/components/CalendarEventModal";
import { ResumePreview } from "@/components/ResumePreview";

const ApplicationCalendar = lazy(() =>
  import("@/components/ApplicationCalendar").then(({ ApplicationCalendar }) => ({ default: ApplicationCalendar })),
);
const ProgressBoard = lazy(() =>
  import("@/components/ProgressBoard").then(({ ProgressBoard }) => ({ default: ProgressBoard })),
);

function DashboardRouteFallback() {
  return <p className="muted">Loading view…</p>;
}

type MenuKey = "overview" | "history" | "progress" | "calendar" | "extension" | "settings";
type IconName =
  | MenuKey
  | "arrow"
  | "briefcase"
  | "calendar"
  | "check"
  | "clock"
  | "phone"
  | "plus"
  | "sparkles"
  | "target"
  | "trend";

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  TAILORED: "Tailored",
  APPLIED: "Applied",
  SCREENING: "Screening",
  HR_CALL: "HR call",
  TECHNICAL: "Technical",
  FINAL: "Final",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
  WITHDRAWN: "Withdrawn",
};

const STATUS_CLASS: Record<ApplicationStatus, string> = {
  TAILORED: "st-tailored",
  APPLIED: "st-applied",
  SCREENING: "st-screening",
  HR_CALL: "st-hr-call",
  TECHNICAL: "st-technical",
  FINAL: "st-final",
  OFFER: "st-offer",
  REJECTED: "st-rejected",
  GHOSTED: "st-ghosted",
  WITHDRAWN: "st-withdrawn",
};

type SavedFilter = { id: string; name: string; filters: Partial<ResumeEventQuery> };
type ExtensionToken = {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  userId?: string;
  owner?: { id: string; email: string; displayName: string | null };
};
type ManualEditorState =
  | { mode: "create" }
  | { mode: "edit"; event: ResumeEventDto };

const initialFilters: Partial<ResumeEventQuery> = {
  q: "",
  company: "",
  title: "",
  jobUrl: "",
  keyword: "",
  sourceEvent: undefined,
  status: undefined,
  hasPhone: undefined,
  sort: "newest",
  page: 1,
  pageSize: 50,
};

const PAGE_SIZES = [25, 50, 100];
const PROFILE_SELECTION_KEY = "rorex_selected_profiles";
const CGG_SOURCE = "cgg_autobid_submitted";
const isCggAutobid = (event: ResumeEventDto) => event.sourceEvent === CGG_SOURCE;

const NAV_ITEMS: Array<[MenuKey, string, IconName, string]> = [
  ["overview", "Overview", "overview", "/dashboard/overview"],
  ["history", "Resume History", "history", "/dashboard/history"],
  ["progress", "Progress", "progress", "/dashboard/progress"],
  ["calendar", "Calendar", "calendar", "/dashboard/calendar"],
  ["extension", "Extension", "extension", "/dashboard/extension"],
  ["settings", "Settings", "settings", "/dashboard/settings"],
];

function profileLabel(profile: ProfileSummary) {
  return profile.displayName || profile.email;
}

function formatHistoryTimestamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function BoardIcon({ name }: { name: string }) {
  const label = name || "Board";
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <span className={`board-icon board-${slug}`} title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        {boardGlyph(label)}
      </svg>
    </span>
  );
}

function boardGlyph(name: string) {
  if (name === "Greenhouse") {
    return (
      <>
        <circle cx="12" cy="12" r="11" fill="#1f8a4c" />
        <path d="M12 17.5V11" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M12 12.2c-2.6 0-3.6-2.5-3.6-3.6 2.5 0 3.6 1.8 3.6 3.6Z" fill="#fff" />
        <path d="M12 13.2c2.6 0 3.6-2.6 3.6-3.7-2.5 0-3.6 1.9-3.6 3.7Z" fill="#d9ffe6" />
      </>
    );
  }
  if (name === "Lever") {
    return (
      <>
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#5b4bff" />
        <path d="M7 7h7.5a3.2 3.2 0 0 1 0 6.4H10.2L16 17.2" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  }
  if (name === "Ashby") {
    return (
      <>
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#111827" />
        <path d="M12 5.5 17.5 16h-2.1l-1-2.2h-4.8L8.6 16H6.5L12 5.5Zm0 4.1-1.5 3.2h3L12 9.6Z" fill="#fff" />
      </>
    );
  }
  if (name === "Workday") {
    return (
      <>
        <circle cx="12" cy="12" r="11" fill="#e26b16" />
        <path d="M6.2 15.5 8.4 8.2h1.7l2 5.2 2-5.2h1.7l2.2 7.3h-1.8l-1.1-4.2-1.8 4.2h-1.4l-1.8-4.2-1.1 4.2H6.2Z" fill="#fff" />
      </>
    );
  }
  if (name === "Workable") {
    return (
      <>
        <circle cx="12" cy="12" r="11" fill="#1570ef" />
        <path d="M6.4 8.2 9.2 15h1.6l1.2-3.2L13.2 15h1.6l2.8-6.8h-1.7l-1.5 4.3-1.4-4.3h-1.6l-1.4 4.3-1.5-4.3H6.4Z" fill="#fff" />
      </>
    );
  }
  if (name === "SmartRecruiters") {
    return (
      <>
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#0b6bcb" />
        <path d="M14.8 8.2c-1.6 0-2.6.9-2.6 2.3 0 2.4 3.6 1.8 3.6 3.2 0 .6-.5 1-1.3 1-.9 0-1.5-.4-1.7-1.1l-1.6.6c.4 1.5 1.7 2.4 3.4 2.4 2 0 3.3-1.1 3.3-2.7 0-2.5-3.6-1.9-3.6-3.2 0-.5.4-.9 1.1-.9.8 0 1.3.4 1.5 1l1.6-.6c-.4-1.4-1.5-2-3.1-2Z" fill="#fff" />
      </>
    );
  }
  if (name === "iCIMS") {
    return (
      <>
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#16324f" />
        <path d="M11.2 7.2h1.6V17h-1.6V7.2Zm.8-2.6a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3Z" fill="#fff" />
      </>
    );
  }
  if (name === "Jobvite") {
    return (
      <>
        <circle cx="12" cy="12" r="11" fill="#2f9e44" />
        <path d="M14.6 16.6V9.2c0-1.5-.8-2.3-2.2-2.3-1.2 0-2 .6-2.3 1.6l1.5.5c.1-.4.4-.7.9-.7.6 0 1 .3 1 .9v.5h-1.4c-2 0-3.2 1-3.2 2.7 0 1.6 1.1 2.6 2.7 2.6 1.1 0 1.9-.5 2.2-1.3h.1v1.1h1.7Zm-3.2-2.3c-.7 0-1.2-.4-1.2-1s.5-1 1.2-1h1.5v1c0 .6-.6 1-1.5 1Z" fill="#fff" />
      </>
    );
  }
  return (
    <>
      <circle cx="12" cy="12" r="11" fill="#4b5563" />
      <path d="M8 10.5h8v6.2H8V10.5Z" fill="none" stroke="#fff" strokeWidth="1.5" />
      <path d="M10 10.5V8.8a2 2 0 0 1 4 0v1.7" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
    </>
  );
}

function jobBoardLabel(jobUrl: string) {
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

function profileQuery(ids: string[], profiles: ProfileSummary[]) {
  return profiles.length > 0 && ids.length === profiles.length ? "all" : ids.join(",");
}

function storedProfileSelection(profiles: ProfileSummary[], currentUserId: string) {
  const defaultSelection = profiles.some((profile) => profile.id === currentUserId)
    ? [currentUserId]
    : profiles.map((profile) => profile.id);
  if (typeof window === "undefined") return defaultSelection;
  try {
    const saved = window.localStorage.getItem(PROFILE_SELECTION_KEY);
    if (saved === null) return defaultSelection;
    const stored = JSON.parse(saved) as string[] | "all";
    if (stored === "all") return profiles.map((profile) => profile.id);
    const validIds = new Set(profiles.map((profile) => profile.id));
    const selected = stored.filter((id) => validIds.has(id));
    return selected.length ? selected : defaultSelection;
  } catch {
    return defaultSelection;
  }
}

function AppIcon({ name, size = 18 }: { name: IconName; size?: number }) {
  const commonProps = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "overview":
      return <svg {...commonProps}><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></svg>;
    case "history":
      return <svg {...commonProps}><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></svg>;
    case "progress":
      return <svg {...commonProps}><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="11" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" /></svg>;
    case "extension":
      return <svg {...commonProps}><path d="M8 3v4M16 3v4M6 7h12v3a6 6 0 0 1-6 6v0a6 6 0 0 1-6-6V7Z" /><path d="M12 16v5" /></svg>;
    case "settings":
      return <svg {...commonProps}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.12 2.12-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.55V20.3h-3v-.09a1.7 1.7 0 0 0-1.03-1.55 1.7 1.7 0 0 0-1.88.34l-.06.06-2.12-2.12.06-.06A1.7 1.7 0 0 0 7 15a1.7 1.7 0 0 0-1.55-1.03H5.3v-3h.15A1.7 1.7 0 0 0 7 9.94a1.7 1.7 0 0 0-.34-1.88L6.6 8l2.12-2.12.06.06a1.7 1.7 0 0 0 1.88.34A1.7 1.7 0 0 0 11.7 4.7v-.1h3v.1a1.7 1.7 0 0 0 1.03 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06L19.8 8l-.06.06a1.7 1.7 0 0 0-.34 1.88 1.7 1.7 0 0 0 1.55 1.03h.05v3h-.05A1.7 1.7 0 0 0 19.4 15Z" /></svg>;
    case "arrow":
      return <svg {...commonProps}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
    case "briefcase":
      return <svg {...commonProps}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2" /></svg>;
    case "calendar":
      return <svg {...commonProps}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>;
    case "check":
      return <svg {...commonProps}><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></svg>;
    case "clock":
      return <svg {...commonProps}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    case "phone":
      return <svg {...commonProps}><path d="M7 3h3l1.5 5-2 1.5a15 15 0 0 0 5 5L16 12.5l5 1.5v3a4 4 0 0 1-4 4C9.27 21 3 14.73 3 7a4 4 0 0 1 4-4Z" /></svg>;
    case "plus":
      return <svg {...commonProps}><path d="M12 5v14M5 12h14" /></svg>;
    case "sparkles":
      return <svg {...commonProps}><path d="m12 3 1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3ZM5 14l.8 2.2L8 17l-2.2.8L5 20l-.8-2.2L2 17l2.2-.8L5 14ZM19 13l.7 1.8 1.8.7-1.8.7L19 18l-.7-1.8-1.8-.7 1.8-.7L19 13Z" /></svg>;
    case "target":
      return <svg {...commonProps}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></svg>;
    case "trend":
      return <svg {...commonProps}><path d="m3 17 6-6 4 4 8-9" /><path d="M15 6h6v6" /></svg>;
  }
}

function ProfileSelector({
  profiles,
  selectedIds,
  currentUserId,
  onChange,
}: {
  profiles: ProfileSummary[];
  selectedIds: string[];
  currentUserId: string | undefined;
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const selected = new Set(selectedIds);
  const visible = profiles.filter((profile) =>
    `${profile.displayName || ""} ${profile.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  const allSelected = profiles.length > 0 && selectedIds.length === profiles.length;

  function toggle(id: string) {
    const next = selected.has(id)
      ? selectedIds.filter((selectedId) => selectedId !== id)
      : [...selectedIds, id];
    if (next.length) onChange(next);
  }

  return (
    <details className="profile-selector">
      <summary className="button secondary compact">
        Profiles: {allSelected ? "All" : selectedIds.length}
      </summary>
      <div className="profile-selector-menu">
        <input
          className="input"
          type="search"
          placeholder="Find a profile..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="profile-selector-actions">
          <button type="button" className="button ghost compact" onClick={() => onChange(profiles.map((profile) => profile.id))}>
            Select all
          </button>
          <button
            type="button"
            className="button ghost compact"
            onClick={() => {
              if (currentUserId) onChange([currentUserId]);
            }}
          >
            My profile
          </button>
        </div>
        <div className="profile-selector-list">
          {visible.map((profile) => (
            <label className="profile-selector-option" key={profile.id}>
              <input
                type="checkbox"
                checked={selected.has(profile.id)}
                onChange={() => toggle(profile.id)}
              />
              <span>
                <strong>{profileLabel(profile)}</strong>
                {profile.displayName ? <small>{profile.email}</small> : null}
              </span>
            </label>
          ))}
          {!visible.length ? <span className="faint">No profiles found.</span> : null}
        </div>
      </div>
    </details>
  );
}

export function DashboardClient() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sidebar = useRef<HTMLElement>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [stats, setStats] = useState<DashboardStatsDto | null>(null);
  const [events, setEvents] = useState<ResumeEventDto[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedEvent, setSelectedEvent] = useState<ResumeEventDto | null>(null);
  const [filters, setFilters] = useState<Partial<ResumeEventQuery>>(initialFilters);
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [tokens, setTokens] = useState<ExtensionToken[]>([]);
  const [newExtensionToken, setNewExtensionToken] = useState("");
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloadingEventId, setDownloadingEventId] = useState<string | null>(null);
  const [exportingUrls, setExportingUrls] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingCompanies, setExportingCompanies] = useState(false);
  const [loading, setLoading] = useState(true);
  const [manualEditor, setManualEditor] = useState<ManualEditorState | null>(null);
  const [eventEditor, setEventEditor] = useState<{
    application: ResumeEventDto;
    applicationEvent?: ApplicationEventDto;
  } | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ResumeEventDto | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [boardRefreshToken, setBoardRefreshToken] = useState(0);
  const detailRequestRef = useRef<string | null>(null);

  useEffect(() => {
    const nav = sidebar.current;
    if (nav && nav.scrollWidth > nav.clientWidth) {
      nav.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
    }
  }, [pathname, loading]);

  function handleAuthError(err: unknown) {
    if (err instanceof Error && "status" in err && err.status === 401) {
      clearAccessToken();
      navigate("/login");
      return true;
    }
    return false;
  }

  async function loadAll(nextFilters = filters) {
    setError("");
    try {
      const [me, profileResult] = await Promise.all([
        api.me(),
        api.profiles(),
      ]);
      const nextSelection = storedProfileSelection(profileResult.profiles, me.user.id);
      const selected = profileQuery(nextSelection, profileResult.profiles);
      const scopedFilters = { ...nextFilters, profileIds: selected };
      const [nextStats, eventResult, filterResult, tokenResult] = await Promise.all([
        api.stats(selected),
        api.events(scopedFilters),
        api.savedFilters(),
        api.extensionTokens(selected),
      ]);
      setUser(me.user);
      setProfiles(profileResult.profiles);
      setSelectedProfileIds(nextSelection);
      setStats(nextStats);
      setEvents(eventResult.events);
      setTotal(eventResult.total);
      setTotalPages(eventResult.totalPages);
      setSavedFilters(filterResult.filters);
      setTokens(tokenResult.tokens);
      setSelectedEvent((current) => current ? eventResult.events.find((row) => row.id === current.id) ?? current : null);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }

  async function loadEvents(nextFilters: Partial<ResumeEventQuery>) {
    setError("");
    try {
      const result = await api.events({
        ...nextFilters,
        profileIds: profileQuery(selectedProfileIds, profiles),
      });
      setEvents(result.events);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setSelectedEvent((current) => current ? result.events.find((row) => row.id === current.id) ?? current : null);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to load events.");
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function applyFilters(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const nextFilters = { ...filters, page: 1 };
    setFilters(nextFilters);
    await loadEvents(nextFilters);
  }

  async function changePage(page: number) {
    const nextFilters = { ...filters, page };
    setFilters(nextFilters);
    await loadEvents(nextFilters);
  }

  async function changePageSize(pageSize: number) {
    const nextFilters = { ...filters, pageSize, page: 1 };
    setFilters(nextFilters);
    await loadEvents(nextFilters);
  }

  async function setStatusFilter(status: ApplicationStatus | undefined) {
    const nextFilters = { ...filters, status, page: 1 };
    setFilters(nextFilters);
    await loadEvents(nextFilters);
  }

  function replaceEvent(updated: ResumeEventDto) {
    setEvents((current) => current.map((row) => (row.id === updated.id ? updated : row)));
    setSelectedEvent((current) => (current?.id === updated.id ? updated : current));
  }

  function rememberInterviewPrompt(updated: AuthUser) {
    setUser(updated);
    setProfiles((current) => current.map((profile) => (
      profile.id === updated.id ? { ...profile, interviewPrompt: updated.interviewPrompt } : profile
    )));
    const applyOwner = (event: ResumeEventDto) => (
      event.owner.id === updated.id
        ? { ...event, owner: { ...event.owner, interviewPrompt: updated.interviewPrompt } }
        : event
    );
    setEvents((current) => current.map(applyOwner));
    setSelectedEvent((current) => (current ? applyOwner(current) : current));
  }

  async function saveInterviewPrompt(interviewPrompt: string, profileId: string) {
    const result = await api.updateInterviewPrompt(interviewPrompt, profileId);
    if (!user || result.user.id === user.id) {
      rememberInterviewPrompt(result.user);
      return;
    }
    setProfiles((current) => current.map((profile) => (
      profile.id === result.user.id
        ? {
            ...profile,
            email: result.user.email,
            displayName: result.user.displayName,
            interviewPrompt: result.user.interviewPrompt,
            role: result.user.role,
          }
        : profile
    )));
    const applyOwner = (event: ResumeEventDto) => (
      event.owner.id === result.user.id
        ? { ...event, owner: { ...event.owner, interviewPrompt: result.user.interviewPrompt } }
        : event
    );
    setEvents((current) => current.map(applyOwner));
    setSelectedEvent((current) => (current ? applyOwner(current) : current));
  }

  async function copyApplicationMaterial(event: ResumeEventDto, mode: "jd" | "resume" | "pack") {
    try {
      let source = event;
      if ((mode === "resume" || mode === "pack") && !source.resumeText) {
        const { event: full } = await api.event(event.id);
        replaceEvent(full);
        source = full;
      }
      const jobDescription = source.jobDescription || "";
      const resume = source.resumeText || "";
      const prompt = source.owner.interviewPrompt || "";
      if (mode === "jd") {
        if (!jobDescription.trim()) throw new Error("No job description is stored for this application.");
        return jobDescription;
      }
      if (mode === "resume") {
        if (!resume.trim()) throw new Error("Resume text is not stored for this application.");
        return resume;
      }
      if (!jobDescription.trim() && !resume.trim()) {
        throw new Error("This application has no job description or resume text.");
      }
      setError("");
      return formatInterviewPack(jobDescription, resume, prompt);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not copy.";
      setError(message);
      throw err;
    }
  }

  async function selectResumeEvent(row: ResumeEventDto) {
    await openResumeEvent(row.id, row);
  }

  async function openResumeEvent(eventId: string, optimistic?: ResumeEventDto) {
    setError("");
    setSelectedEvent(optimistic || null);
    setLoadingDetailId(eventId);
    detailRequestRef.current = eventId;
    try {
      const { event } = await api.event(eventId);
      replaceEvent(event);
      if (detailRequestRef.current === eventId) {
        setSelectedEvent(event);
      }
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to load resume history details.");
    } finally {
      if (detailRequestRef.current === eventId) {
        setLoadingDetailId((current) => (current === eventId ? null : current));
      }
    }
  }

  function refreshBoard() {
    setBoardRefreshToken((current) => current + 1);
  }

  async function refreshStats() {
    try {
      setStats(await api.stats(profileQuery(selectedProfileIds, profiles)));
    } catch {
      // stats refresh is best-effort after inline updates
    }
  }

  async function changeProfileSelection(ids: string[]) {
    if (!ids.length) return;
    setSelectedProfileIds(ids);
    window.localStorage.setItem(
      PROFILE_SELECTION_KEY,
      JSON.stringify(ids.length === profiles.length ? "all" : ids),
    );
    const selected = profileQuery(ids, profiles);
    const nextFilters = { ...filters, page: 1 };
    setFilters(nextFilters);
    setSelectedEvent(null);
    setManualEditor(null);
    setEventEditor(null);
    setError("");
    try {
      const [nextStats, eventResult, tokenResult] = await Promise.all([
        api.stats(selected),
        api.events({ ...nextFilters, profileIds: selected }),
        api.extensionTokens(selected),
      ]);
      setStats(nextStats);
      setEvents(eventResult.events);
      setTotal(eventResult.total);
      setTotalPages(eventResult.totalPages);
      setTokens(tokenResult.tokens);
      setNewExtensionToken("");
      setBoardRefreshToken((current) => current + 1);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to change profile selection.");
    }
  }

  async function updateApplication(id: string, patch: UpdateApplicationInput) {
    setError("");
    try {
      const { event } = await api.updateEvent(id, patch);
      replaceEvent(event);
      if (patch.status !== undefined) refreshBoard();
      void refreshStats();
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to update application.");
    }
  }

  async function createManualHistory(payload: ManualResumeEventInput) {
    setError("");
    try {
      const { event } = await api.createManualEvent(payload);
      setEvents((current) => [event, ...current.filter((row) => row.id !== event.id)]);
      setTotal((current) => current + 1);
      setSelectedEvent(event);
      setManualEditor(null);
      void refreshStats();
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to add resume history.");
    }
  }

  async function updateManualHistory(id: string, payload: ManualResumeEventInput) {
    setError("");
    try {
      const { event } = await api.updateEvent(id, payload);
      replaceEvent(event);
      setManualEditor(null);
      refreshBoard();
      void refreshStats();
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to update resume history.");
    }
  }

  async function deleteResumeHistory(id: string) {
    setError("");
    setDeletingEventId(id);
    try {
      await api.deleteEvent(id);
      setSelectedEvent((current) => current?.id === id ? null : current);
      const pageSize = filters.pageSize || 50;
      const nextTotal = Math.max(0, total - 1);
      const nextPage = Math.min(filters.page || 1, Math.max(1, Math.ceil(nextTotal / pageSize)));
      const nextFilters = { ...filters, page: nextPage };
      setFilters(nextFilters);
      await loadEvents(nextFilters);
      setManualEditor((current) => (current?.mode === "edit" && current.event.id === id ? null : current));
      setDeleteCandidate(null);
      refreshBoard();
      void refreshStats();
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to delete resume history.");
    } finally {
      setDeletingEventId(null);
    }
  }

  function requestDeleteResumeHistory(event: ResumeEventDto) {
    detailRequestRef.current = null;
    setSelectedEvent(null);
    setLoadingDetailId(null);
    setDeleteCandidate(event);
  }

  async function saveCurrentFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const formElement = event.currentTarget;
    await api.createSavedFilter(String(form.get("name")), filters);
    const result = await api.savedFilters();
    setSavedFilters(result.filters);
    formElement.reset();
  }

  async function createExtensionToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const formElement = event.currentTarget;
    const profileId = String(form.get("profileId") || "");
    const result = await api.createExtensionToken(String(form.get("name") || "Chrome Extension"), profileId || undefined);
    setNewExtensionToken(result.token);
    const tokenResult = await api.extensionTokens(profileQuery(selectedProfileIds, profiles));
    setTokens(tokenResult.tokens);
    formElement.reset();
  }

  async function downloadResumeFile(event: ResumeEventDto) {
    setDownloadError("");
    if (!event.hasResumeFile) {
      setDownloadError("This resume was synced before file storage was enabled. Sync it again from the extension to store the PDF or DOCX file.");
      return;
    }

    setDownloadingEventId(event.id);
    try {
      const { blob, filename } = await api.downloadResumeFile(event.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = resumeDownloadFilename({
        headerFilename: filename,
        blobType: blob.type,
        storedFilename: event.resumeFilename,
        storedMimeType: event.resumeMimeType,
      });
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Could not download resume file.");
    } finally {
      setDownloadingEventId(null);
    }
  }

  async function exportHistoryCsv() {
    setError("");
    setExportingCsv(true);
    try {
      const profileIds = profileQuery(selectedProfileIds, profiles);
      const csv = await historyCsv(page => api.events({ ...filters, profileIds, page, pageSize: 100 }));
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `resume-history-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to export resume history.");
    } finally {
      setExportingCsv(false);
    }
  }

  async function exportSearchedJobUrls() {
    setError("");
    setExportingUrls(true);
    try {
      const { urls } = await api.eventUrls({
        ...filters,
        profileIds: profileQuery(selectedProfileIds, profiles),
      });
      if (!urls.length) {
        setError("No job URLs match the current filters.");
        return;
      }
      const blob = new Blob([`${urls.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `paul-job-urls-${new Date().toISOString().slice(0, 10)}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to extract job URLs.");
    } finally {
      setExportingUrls(false);
    }
  }

  async function exportAppliedCompanies() {
    setError("");
    setExportingCompanies(true);
    try {
      const { companies } = await api.appliedCompanies({
        ...filters,
        profileIds: profileQuery(selectedProfileIds, profiles),
      });
      if (!companies.length) {
        setError("No applied companies match the current filters.");
        return;
      }
      const blob = new Blob([`${companies.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `paul-applied-companies-${new Date().toISOString().slice(0, 10)}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to extract applied companies.");
    } finally {
      setExportingCompanies(false);
    }
  }

  async function signOut() {
    await logout().catch(() => clearAccessToken());
    navigate("/login");
  }

  if (loading) {
    return (
      <div className="shell">
        <header className="topbar">
          <BrandLogo />
        </header>
        <aside className="sidebar" />
        <main className="main">
          <p className="muted">Loading Paul dashboard…</p>
        </main>
      </div>
    );
  }

  const initials = (user?.displayName || user?.email || "?").slice(0, 2);
  const accountName = user?.displayName || user?.email.split("@")[0] || "Your account";
  const isAdmin = user?.role === "admin";
  const managedProfiles = profiles.filter((profile) => selectedProfileIds.includes(profile.id));
  const canEdit = isAdmin || (managedProfiles.length === 1 && managedProfiles[0]?.id === user?.id);

  return (
    <div className="shell">
      <header className="topbar">
        <BrandLogo />
        <span className="spacer" />
        {isAdmin ? (
          <ProfileSelector
            profiles={profiles}
            selectedIds={selectedProfileIds}
            currentUserId={user?.id}
            onChange={(ids) => void changeProfileSelection(ids)}
          />
        ) : null}
        <span className="user-chip">
          <span className="avatar">{initials}</span>
          <span className="user-meta">
            <strong>{accountName}</strong>
            <span>{user?.email}</span>
          </span>
        </span>
        <button className="button ghost compact" onClick={signOut}>
          Sign out
        </button>
      </header>

      <nav className="sidebar" aria-label="Workspace" ref={sidebar}>
        <p className="section-label">Workspace</p>
        {NAV_ITEMS.map(([key, label, icon, path]) => (
          <NavLink key={key} title={label} aria-label={label} className={({ isActive }) => `nav-button ${isActive ? "active" : ""}`} to={path}>
            <span className="nav-icon"><AppIcon name={icon} size={17} /></span>
            <span className="nav-text">{key === "history" ? <><span className="nav-long">Resume </span>History</> : label}</span>
          </NavLink>
        ))}
        {isAdmin ? (
          <div className="sidebar-footer">
            <NavLink className="nav-button" aria-label="Access control" title="Access control" to="/admin">
              <span className="nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 3 5 6v6c0 4.5 3 6.8 7 8 4-1.2 7-3.5 7-8V6l-7-3Z" />
                </svg>
              </span>
              <span className="nav-text"><span className="nav-long">Access control</span><span className="nav-short">Admin</span></span>
            </NavLink>
          </div>
        ) : null}
      </nav>

      <main className="main">
        {error ? <p className="error">{error}</p> : null}
        {downloadError ? <p className="error">{downloadError}</p> : null}
        <Routes>
          <Route index element={<Navigate to="overview" replace />} />
          <Route
            path="overview"
            element={
              <Overview
                stats={stats}
                userName={accountName}
                openHistory={() => navigate("/dashboard/history")}
                addApplication={() => {
                  setManualEditor({ mode: "create" });
                  navigate("/dashboard/history");
                }}
                canEdit={canEdit}
              />
            }
          />
          <Route
            path="history"
            element={
              <History
                canEdit={canEdit}
                isAdmin={isAdmin}
                currentUserId={user?.id}
                ownerChoices={isAdmin && managedProfiles.length > 1 ? managedProfiles : []}
                defaultOwnerId={isAdmin && managedProfiles.length === 1 ? managedProfiles[0]?.id : undefined}
                events={events}
                total={total}
                totalPages={totalPages}
                filters={filters}
                setFilters={setFilters}
                applyFilters={applyFilters}
                changePage={changePage}
                changePageSize={changePageSize}
                setStatusFilter={setStatusFilter}
                statusCounts={stats?.statusCounts ?? null}
                savedFilters={savedFilters}
                saveCurrentFilter={saveCurrentFilter}
                applySavedFilter={async (saved) => {
                  const nextFilters = { ...initialFilters, ...saved.filters, page: 1, pageSize: filters.pageSize };
                  setFilters(nextFilters);
                  await loadEvents(nextFilters);
                }}
                selectedEvent={selectedEvent}
                selectEvent={selectResumeEvent}
                loadingDetailId={loadingDetailId}
                downloadResumeFile={downloadResumeFile}
                downloadingEventId={downloadingEventId}
                exportHistoryCsv={exportHistoryCsv}
                exportingCsv={exportingCsv}
                exportSearchedJobUrls={exportSearchedJobUrls}
                exportingUrls={exportingUrls}
                exportAppliedCompanies={exportAppliedCompanies}
                exportingCompanies={exportingCompanies}
                updateApplication={updateApplication}
                manualEditor={manualEditor}
                openManualCreate={() => setManualEditor({ mode: "create" })}
                openManualEdit={(event) => setManualEditor({ mode: "edit", event })}
                closeManualEditor={() => setManualEditor(null)}
                createManualHistory={createManualHistory}
                updateManualHistory={updateManualHistory}
                requestDeleteResumeHistory={requestDeleteResumeHistory}
                copyApplicationMaterial={copyApplicationMaterial}
              />
            }
          />
          <Route
            path="progress"
            element={
              <Suspense fallback={<DashboardRouteFallback />}>
                <ProgressBoard
                  refreshToken={boardRefreshToken}
                  onOpenEvent={(eventId) => void openResumeEvent(eventId)}
                  profileIds={profileQuery(selectedProfileIds, profiles)}
                />
              </Suspense>
            }
          />
          <Route
            path="calendar"
            element={
              <Suspense fallback={<DashboardRouteFallback />}>
                <ApplicationCalendar
                  onBoardChanged={refreshBoard}
                  profileIds={profileQuery(selectedProfileIds, profiles)}
                  currentUserId={user?.id || ""}
                  readOnly={!canEdit}
                />
              </Suspense>
            }
          />
          <Route
            path="extension"
            element={
              <ExtensionSetup
                tokens={tokens}
                newExtensionToken={newExtensionToken}
                createExtensionToken={createExtensionToken}
                profiles={managedProfiles}
                revokeToken={async (id) => {
                  await api.revokeExtensionToken(id);
                  const result = await api.extensionTokens(profileQuery(selectedProfileIds, profiles));
                  setTokens(result.tokens);
                }}
              />
            }
          />
          <Route path="settings" element={<Settings sessionUser={user} profiles={managedProfiles} onSaveInterviewPrompt={saveInterviewPrompt} />} />
          <Route path="*" element={<Navigate to="overview" replace />} />
        </Routes>
      </main>
      {selectedEvent ? (
        <AccessibleModal
          title={`${selectedEvent.companyName || selectedEvent.extractedCompanyName || "Unknown company"} application`}
          onClose={() => {
            detailRequestRef.current = null;
            setSelectedEvent(null);
            setLoadingDetailId(null);
          }}
          className="application-detail-modal"
        >
          <JobDetailPane
            event={selectedEvent}
            canEdit={isAdmin || selectedEvent.owner.id === user?.id}
            isLoadingDetail={loadingDetailId === selectedEvent.id}
            downloadResumeFile={downloadResumeFile}
            downloadingEventId={downloadingEventId}
            updateApplication={updateApplication}
            openManualEdit={(event) => {
              setSelectedEvent(null);
              setManualEditor({ mode: "edit", event });
              navigate("/dashboard/history");
            }}
            requestDeleteResumeHistory={requestDeleteResumeHistory}
            copyApplicationMaterial={copyApplicationMaterial}
            addApplicationEvent={(application) => setEventEditor({ application })}
            editApplicationEvent={(application, applicationEvent) => setEventEditor({ application, applicationEvent })}
          />
        </AccessibleModal>
      ) : loadingDetailId ? (
        <AccessibleModal title="Loading application" onClose={() => {
          detailRequestRef.current = null;
          setLoadingDetailId(null);
        }} className="application-detail-modal">
          <div className="progress-state"><strong>Loading application details…</strong><span>Fetching the full application record and events.</span></div>
        </AccessibleModal>
      ) : null}
      {deleteCandidate ? (
        <ConfirmDeleteModal
          event={deleteCandidate}
          isDeleting={deletingEventId === deleteCandidate.id}
          onCancel={() => setDeleteCandidate(null)}
          onConfirm={() => void deleteResumeHistory(deleteCandidate.id)}
        />
      ) : null}
      {eventEditor ? (
        <CalendarEventModal
          initialEvent={eventEditor.applicationEvent}
          initialApplicationId={eventEditor.application.id}
          fixedApplicationLabel={`${eventEditor.application.companyName || eventEditor.application.extractedCompanyName || "Unknown company"} — ${eventEditor.application.jobTitle || eventEditor.application.extractedJobTitle || "Unknown role"}`}
          onClose={() => setEventEditor(null)}
          onSaved={() => {
            void openResumeEvent(eventEditor.application.id);
            refreshBoard();
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------------- Overview ---------------- */

function parseActivityDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-");
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

function activityDateParts(dateKey: string) {
  const date = parseActivityDate(dateKey);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(date);
  return {
    month: format({ month: "short" }),
    day: format({ day: "numeric" }),
    weekday: format({ weekday: "short" }),
  };
}

function activityLongLabel(dateKey: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parseActivityDate(dateKey));
}

function activityWeekParts(dateKey: string) {
  const start = parseActivityDate(dateKey);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  const startLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" }).format(start);
  const endLabel = new Intl.DateTimeFormat(undefined, {
    month: start.getUTCMonth() === end.getUTCMonth() ? undefined : "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(end);
  return { start: startLabel, end: `– ${endLabel}` };
}

function shareOfTotal(count: number, total: number) {
  if (!total || count <= 0) return "0%";
  const pct = (count / total) * 100;
  if (pct < 1) return "<1%";
  if (pct < 10) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}

function activityAxisMax(value: number) {
  if (value <= 4) return 4;
  const rawStep = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  return Math.ceil(rawStep / magnitude) * magnitude * 4;
}

function Overview({
  stats,
  userName,
  openHistory,
  addApplication,
  canEdit,
}: {
  stats: DashboardStatsDto | null;
  userName: string;
  openHistory: () => void;
  addApplication: () => void;
  canEdit: boolean;
}) {
  const [activityView, setActivityView] = useState<"daily" | "weekly">("daily");
  const [hoveredActivity, setHoveredActivity] = useState<string | null>(null);
  if (!stats) return <p className="muted">No dashboard data yet.</p>;

  const phoneRate = stats.totalEvents ? Math.round((stats.withRecruiterPhone / stats.totalEvents) * 100) : 0;
  const activeInterviews = stats.statusCounts.SCREENING + stats.statusCounts.HR_CALL + stats.statusCounts.TECHNICAL + stats.statusCounts.FINAL;
  const activityRows = activityView === "daily"
    ? stats.dailyActivity.map((row, index, all) => {
      const parts = activityDateParts(row.day);
      const previous = all[index - 1];
      const previousMonth = previous ? activityDateParts(previous.day).month : "";
      const showMonth = parts.month !== previousMonth;
      return {
        key: row.day,
        count: row.count,
        fullLabel: activityLongLabel(row.day),
        primary: parts.day,
        secondary: showMonth ? parts.month : parts.weekday,
        secondaryIsMonth: showMonth,
      };
    })
    : stats.weeklyActivity.map((row) => {
      const parts = activityWeekParts(row.week);
      return {
        key: row.week,
        count: row.count,
        fullLabel: `Week of ${activityLongLabel(row.week)}`,
        primary: parts.start,
        secondary: parts.end,
        secondaryIsMonth: false,
      };
    });
  const maxActivity = Math.max(1, ...activityRows.map((row) => row.count));
  const axisMax = activityAxisMax(maxActivity);
  const axisTicks = Array.from({ length: 5 }, (_, index) => Math.round(axisMax - (axisMax / 4) * index));
  const activityTotal = activityRows.reduce((sum, row) => sum + row.count, 0);
  const activityAverage = activityRows.length ? activityTotal / activityRows.length : 0;
  const hoveredRow = activityRows.find((row) => row.key === hoveredActivity) ?? null;
  const peakRow = activityRows.reduce<(typeof activityRows)[number] | null>(
    (best, row) => (!best || row.count >= best.count ? row : best),
    null,
  );
  const focusRow = hoveredRow ?? (peakRow && peakRow.count > 0 ? peakRow : null);
  const strongestDay = stats.dailyActivity.reduce<(typeof stats.dailyActivity)[number] | null>(
    (best, row) => (!best || row.count > best.count ? row : best),
    null,
  );
  const firstName = userName.split(/\s|@/)[0];
  const todayLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="overview-page">
      <div className="page-head overview-head">
        <div>
          <span className="page-eyebrow">{todayLabel}</span>
          <h1>Welcome back, {firstName}</h1>
          <p className="sub">Your job search at a glance.</p>
        </div>
        <div className="overview-actions">
          <button className="button secondary" onClick={openHistory}>
            View history <AppIcon name="arrow" size={15} />
          </button>
          {canEdit ? (
            <button className="button" onClick={addApplication}>
              <AppIcon name="plus" size={16} /> Add application
            </button>
          ) : null}
        </div>
      </div>

      <div className="kpi-row">
        <Kpi label="Tracked this week" value={stats.eventsThisWeek} hint={`${stats.eventsToday} tracked today`} icon="calendar" />
        <Kpi label="Tracked this month" value={stats.eventsThisMonth} hint={`${stats.avgPerDay} daily average`} icon="flag" />
        <Kpi label="In interviews" value={activeInterviews} hint="Active opportunities" icon="scroll" />
        <Kpi label="Offers" value={stats.statusCounts.OFFER} hint="All-time offers" icon="trophy" />
      </div>

      <section className="panel activity-card">
        <div className="card-head">
          <div>
            <h3>Tracked role activity</h3>
            <span className="card-subtitle">Applications tracked {activityView === "daily" ? "per day" : "per week"}.</span>
          </div>
          <div className="segmented-control" aria-label="Activity range">
            <button
              className={activityView === "daily" ? "active" : ""}
              type="button"
              onClick={() => {
                setActivityView("daily");
                setHoveredActivity(null);
              }}
            >
              30 days
            </button>
            <button
              className={activityView === "weekly" ? "active" : ""}
              type="button"
              onClick={() => {
                setActivityView("weekly");
                setHoveredActivity(null);
              }}
            >
              12 weeks
            </button>
          </div>
        </div>
        {activityRows.some((row) => row.count > 0) ? (
          <>
            <div className="activity-summary" aria-label="Activity summary">
              <div>
                <span>Total</span>
                <strong>{activityTotal.toLocaleString()}</strong>
              </div>
              <div>
                <span>Average</span>
                <strong>{activityAverage.toFixed(1)}</strong>
                <small>per {activityView === "daily" ? "day" : "week"}</small>
              </div>
              <div>
                <span>Peak</span>
                <strong>{maxActivity.toLocaleString()}</strong>
              </div>
            </div>
            <p className="activity-focus">
              {focusRow ? (
                <>
                  <strong>{focusRow.count.toLocaleString()}</strong>
                  {" "}
                  {focusRow.count === 1 ? "role" : "roles"}
                  {" · "}
                  {hoveredRow ? focusRow.fullLabel : `Peak · ${focusRow.fullLabel}`}
                </>
              ) : null}
            </p>
            <div className="activity-chart">
              <div className="activity-y-axis" aria-hidden="true">
                {axisTicks.map((tick) => <span key={tick}>{tick.toLocaleString()}</span>)}
              </div>
              <div className="activity-scroll">
                <div
                  className={`activity-bars ${activityView}`}
                  role="list"
                  aria-label={`${activityTotal} roles tracked over the last ${activityRows.length} ${activityView === "daily" ? "days" : "weeks"}`}
                  onMouseLeave={() => setHoveredActivity(null)}
                >
                  {activityRows.map((row) => (
                    <div
                      className={`activity-col${row.count === maxActivity && row.count > 0 ? " is-peak" : ""}${row.count === 0 ? " is-zero" : ""}${hoveredRow?.key === row.key ? " is-hot" : ""}`}
                      key={row.key}
                      role="listitem"
                      aria-label={`${row.fullLabel}: ${row.count} roles`}
                      onMouseEnter={() => setHoveredActivity(row.key)}
                    >
                      <span className="activity-plot">
                        <span className="activity-bar-slot">
                          <span
                            className="activity-bar"
                            style={row.count > 0 ? { height: `${(row.count / axisMax) * 100}%` } : undefined}
                          >
                            {row.count > 0 ? <span className="activity-count">{row.count.toLocaleString()}</span> : null}
                          </span>
                        </span>
                      </span>
                      <span className="activity-xlabel">
                        <span className="activity-xlabel-primary">{row.primary}</span>
                        <span className={`activity-xlabel-secondary${row.secondaryIsMonth ? " is-month" : ""}`}>{row.secondary}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <p className="empty">No roles tracked in this period yet.</p>
        )}
      </section>

      <div className="overview-detail">
        <section className="panel snapshot-card">
          <div className="card-head">
            <div>
              <h3>Job search snapshot</h3>
              <span className="card-subtitle">A quick read on your progress.</span>
            </div>
            <span className="snapshot-icon"><AppIcon name="sparkles" size={18} /></span>
          </div>
          <div className="snapshot-list">
            <div className="snapshot-row">
              <span className="snapshot-row-icon blue"><AppIcon name="target" size={17} /></span>
              <span><strong>{stats.totalEvents.toLocaleString()}</strong><small>Total roles tracked</small></span>
            </div>
            <div className="snapshot-row">
              <span className="snapshot-row-icon green"><AppIcon name="phone" size={17} /></span>
              <span><strong>{phoneRate}%</strong><small>Include recruiter contact details</small></span>
            </div>
            <div className="snapshot-row">
              <span className="snapshot-row-icon violet"><AppIcon name="clock" size={17} /></span>
              <span><strong>{strongestDay?.count ?? 0}</strong><small>Applications on your strongest recent day</small></span>
            </div>
          </div>
        </section>

        <section className="panel leaderboard-card">
          <div className="card-head">
            <div>
              <h3>Where you’re applying</h3>
              <span className="card-subtitle">Rank, share of your search, latest activity, and current status.</span>
            </div>
          </div>
          <div className="leaderboard-grid">
            <LeaderboardColumn
              heading="Top companies"
              tone="companies"
              distinct={stats.distinctCompanies}
              total={stats.totalEvents}
              rows={stats.topCompanies.map((row) => ({
                label: row.companyName,
                count: row.count,
                lastActivityAt: row.lastActivityAt,
                statusCounts: row.statusCounts,
              }))}
            />
            <LeaderboardColumn
              heading="Top roles"
              tone="roles"
              distinct={stats.distinctTitles}
              total={stats.totalEvents}
              rows={stats.topTitles.map((row) => ({
                label: row.jobTitle,
                count: row.count,
                lastActivityAt: row.lastActivityAt,
                statusCounts: row.statusCounts,
              }))}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: number;
  hint?: string;
  icon: "calendar" | "flag" | "scroll" | "trophy";
}) {
  return (
    <div className="panel kpi">
      <span className="kpi-icon"><PixelIcon name={icon} size={40} /></span>
      <span className="kpi-copy">
        <span className="kpi-label">{label}</span>
        <span className="kpi-value">{value.toLocaleString()}</span>
        {hint ? <span className="kpi-hint">{hint}</span> : null}
      </span>
    </div>
  );
}

function formatRelativeDate(value: string) {
  const date = new Date(value);
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfToday - startOfDate) / 86_400_000);

  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function ConfirmDeleteModal({
  event,
  isDeleting,
  onCancel,
  onConfirm,
}: {
  event: ResumeEventDto;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const company = event.companyName || event.extractedCompanyName || "Unknown company";
  const title = event.jobTitle || event.extractedJobTitle || "Unknown title";

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <section className="panel confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-history-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="confirm-icon">!</div>
        <div>
          <h3 id="delete-history-title">Delete resume history?</h3>
          <p>
            This will permanently delete <strong>{company}</strong> - {title}, including any interview rounds.
          </p>
        </div>
        <div className="confirm-actions">
          <button className="button ghost" type="button" onClick={onCancel} disabled={isDeleting}>
            Cancel
          </button>
          <button className="button danger" type="button" onClick={onConfirm} disabled={isDeleting}>
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </section>
    </div>
  );
}

function LeaderboardColumn({
  heading,
  tone,
  distinct,
  rows,
  total,
}: {
  heading: string;
  tone: "companies" | "roles";
  distinct: number;
  rows: Array<{
    label: string;
    count: number;
    lastActivityAt: string;
    statusCounts: Partial<Record<ApplicationStatus, number>>;
  }>;
  total: number;
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  const scopeLabel = distinct > rows.length ? `Showing ${rows.length} of ${distinct}` : `${distinct} total`;

  return (
    <div className={`leader-col ${tone}`}>
      <div className="leader-col-head">
        <span className="mini-heading">{heading}</span>
        <span className="leader-col-meta">{rows.length ? scopeLabel : "None yet"}</span>
      </div>
      {rows.length ? (
        <ol className="leader-list">
          {rows.map((row, index) => {
            const pills = APPLICATION_STATUSES.flatMap((status) => {
              const count = row.statusCounts[status] ?? 0;
              return count > 0 ? [{ status, count }] : [];
            });
            return (
              <li className="leader-row" key={row.label}>
                <span className="leader-rank">{index + 1}</span>
                <div className="leader-main">
                  <div className="leader-title-line">
                    <strong className="leader-name">{row.label}</strong>
                    <span className="leader-count">{row.count.toLocaleString()}</span>
                  </div>
                  <span className="leader-bar" aria-hidden="true">
                    <i style={{ width: `${(row.count / max) * 100}%` }} />
                  </span>
                  <div className="leader-meta">
                    <span>{shareOfTotal(row.count, total)} of all tracked roles</span>
                    {row.lastActivityAt ? <span>Last activity {formatRelativeDate(row.lastActivityAt)}</span> : null}
                  </div>
                  {pills.length ? (
                    <div className="leader-statuses">
                      {pills.map((pill) => (
                        <span className={`badge ${STATUS_CLASS[pill.status]}`} key={pill.status}>
                          {STATUS_LABELS[pill.status]} {pill.count}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">No data yet.</p>
      )}
    </div>
  );
}

/* ---------------- History (master-detail) ---------------- */

function History({
  canEdit,
  isAdmin,
  currentUserId,
  ownerChoices,
  defaultOwnerId,
  events,
  total,
  totalPages,
  filters,
  setFilters,
  applyFilters,
  changePage,
  changePageSize,
  setStatusFilter,
  statusCounts,
  savedFilters,
  saveCurrentFilter,
  applySavedFilter,
  selectedEvent,
  selectEvent,
  loadingDetailId,
  downloadResumeFile,
  downloadingEventId,
  exportHistoryCsv,
  exportingCsv,
  exportSearchedJobUrls,
  exportingUrls,
  exportAppliedCompanies,
  exportingCompanies,
  updateApplication,
  manualEditor,
  openManualCreate,
  openManualEdit,
  closeManualEditor,
  createManualHistory,
  updateManualHistory,
  requestDeleteResumeHistory,
  copyApplicationMaterial,
}: {
  canEdit: boolean;
  isAdmin: boolean;
  currentUserId: string | undefined;
  ownerChoices: ProfileSummary[];
  defaultOwnerId?: string;
  events: ResumeEventDto[];
  total: number;
  totalPages: number;
  filters: Partial<ResumeEventQuery>;
  setFilters: (filters: Partial<ResumeEventQuery>) => void;
  applyFilters: (event?: FormEvent<HTMLFormElement>) => Promise<void>;
  changePage: (page: number) => Promise<void>;
  changePageSize: (pageSize: number) => Promise<void>;
  setStatusFilter: (status: ApplicationStatus | undefined) => Promise<void>;
  statusCounts: Record<ApplicationStatus, number> | null;
  savedFilters: SavedFilter[];
  saveCurrentFilter: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  applySavedFilter: (saved: SavedFilter) => Promise<void>;
  selectedEvent: ResumeEventDto | null;
  selectEvent: (event: ResumeEventDto) => Promise<void>;
  loadingDetailId: string | null;
  downloadResumeFile: (event: ResumeEventDto) => Promise<void>;
  downloadingEventId: string | null;
  exportHistoryCsv: () => Promise<void>;
  exportingCsv: boolean;
  exportSearchedJobUrls: () => Promise<void>;
  exportingUrls: boolean;
  exportAppliedCompanies: () => Promise<void>;
  exportingCompanies: boolean;
  updateApplication: (id: string, patch: UpdateApplicationInput) => Promise<void>;
  manualEditor: ManualEditorState | null;
  openManualCreate: () => void;
  openManualEdit: (event: ResumeEventDto) => void;
  closeManualEditor: () => void;
  createManualHistory: (payload: ManualResumeEventInput) => Promise<void>;
  updateManualHistory: (id: string, payload: ManualResumeEventInput) => Promise<void>;
  requestDeleteResumeHistory: (event: ResumeEventDto) => void;
  copyApplicationMaterial: (event: ResumeEventDto, mode: "jd" | "resume" | "pack") => Promise<string>;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const page = filters.page || 1;
  const pageSize = filters.pageSize || 50;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1><PixelIcon name="scroll" size={40} />Resume History</h1>
          <p className="sub">
            {total.toLocaleString()} synced downloads{savedFilters.length ? ` · ${savedFilters.length} saved filters` : ""}
          </p>
        </div>
        <div className="history-head-actions">
          {canEdit ? (
            <button className="button compact" type="button" onClick={openManualCreate}>
              + Add history
            </button>
          ) : null}
          <form className="saved-filter-form" onSubmit={saveCurrentFilter}>
            {savedFilters.map((saved) => (
              <button key={saved.id} type="button" className="button ghost compact" onClick={() => void applySavedFilter(saved)}>
                {saved.name}
              </button>
            ))}
            <input className="input" aria-label="Saved filter name" style={{ width: 140 }} name="name" placeholder="Save filter as..." required />
            <button className="button secondary compact" type="submit">
              Save
            </button>
          </form>
        </div>
      </div>

      <div className="status-chips">
        <button
          type="button"
          className={`status-chip ${!filters.status ? "active" : ""}`}
          onClick={() => void setStatusFilter(undefined)}
        >
          All
          {statusCounts ? <span className="count">{APPLICATION_STATUSES.reduce((sum, status) => sum + statusCounts[status], 0)}</span> : null}
        </button>
        {APPLICATION_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            className={`status-chip ${STATUS_CLASS[status]} ${filters.status === status ? "active" : ""}`}
            onClick={() => void setStatusFilter(filters.status === status ? undefined : status)}
          >
            {STATUS_LABELS[status]}
            {statusCounts ? <span className="count">{statusCounts[status]}</span> : null}
          </button>
        ))}
      </div>

      {manualEditor ? (
        <ManualResumeHistoryForm
          mode={manualEditor.mode}
          event={manualEditor.mode === "edit" ? manualEditor.event : null}
          ownerChoices={ownerChoices}
          defaultOwnerId={defaultOwnerId}
          onCancel={closeManualEditor}
          onCreate={createManualHistory}
          onUpdate={updateManualHistory}
        />
      ) : null}

      <div className="history-table-only">
        <section className="panel">
          <form className={filtersOpen ? "toolbar expanded" : "toolbar"} onSubmit={applyFilters}>
            <button className="button secondary filters-toggle" type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
              {filtersOpen ? "Less" : "Filters"} {filtersOpen ? "−" : "+"}
            </button>
            <label className="field">
              Keyword
              <input className="input" placeholder="Words (space-separated), any field..." value={filters.q || ""} onChange={(event) => setFilters({ ...filters, q: event.target.value })} />
            </label>
            <label className="field">
              Company
              <input className="input" placeholder="Company words..." value={filters.company || ""} onChange={(event) => setFilters({ ...filters, company: event.target.value })} />
            </label>
            <label className="field">
              Title
              <input className="input" placeholder="Title words..." value={filters.title || ""} onChange={(event) => setFilters({ ...filters, title: event.target.value })} />
            </label>
            <label className="field">
              Job URL
              <input className="input" type="search" placeholder="URL words..." value={filters.jobUrl || ""} onChange={(event) => setFilters({ ...filters, jobUrl: event.target.value })} />
            </label>
            <label className="field narrow">
              Phone
              <select className="select" value={String(filters.hasPhone ?? "")} onChange={(event) => setFilters({ ...filters, hasPhone: event.target.value === "" ? undefined : event.target.value === "true" })}>
                <option value="">Any</option>
                <option value="true">Has phone</option>
                <option value="false">No phone</option>
              </select>
            </label>
            <label className="field narrow">
              Source
              <select
                className="select"
                value={filters.sourceEvent || ""}
                onChange={(event) => setFilters({
                  ...filters,
                  sourceEvent: event.target.value ? event.target.value as ResumeEventQuery["sourceEvent"] : undefined,
                })}
              >
                <option value="">Any</option>
                <option value={CGG_SOURCE}>CGG Autobid</option>
              </select>
            </label>
            <label className="field narrow">
              From
              <input className="input" type="date" value={filters.dateFrom || ""} onChange={(event) => setFilters({ ...filters, dateFrom: event.target.value })} />
            </label>
            <label className="field narrow">
              To
              <input className="input" type="date" value={filters.dateTo || ""} onChange={(event) => setFilters({ ...filters, dateTo: event.target.value })} />
            </label>
            <label className="field narrow">
              Sort
              <select className="select" value={filters.sort || "newest"} onChange={(event) => setFilters({ ...filters, sort: event.target.value as ResumeEventQuery["sort"] })}>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="company">Company A-Z</option>
                <option value="title">Title A-Z</option>
              </select>
            </label>
            <button className="button" type="submit">
              Search
            </button>
            <button className="button secondary" type="button" disabled={exportingCsv} onClick={() => void exportHistoryCsv()}>
              {exportingCsv ? "Exporting…" : "Export CSV"}
            </button>
            <button className="button secondary extract" type="button" disabled={exportingUrls} onClick={() => void exportSearchedJobUrls()}>
              {exportingUrls ? "Extracting…" : "Extract URLs"}
            </button>
            <button
              className="button secondary extract"
              type="button"
              disabled={exportingCompanies}
              title="Download unique company names with an applied or later status. Other history filters still apply."
              onClick={() => void exportAppliedCompanies()}
            >
              {exportingCompanies ? "Extracting…" : "Extract companies"}
            </button>
          </form>

          <div className="table-wrap">
            <table className="table history-table">
              <thead>
                <tr>
                  <th className="col-no">No</th>
                  <th className="col-profile">Profile</th>
                  <th className="col-company">Company</th>
                  <th className="col-title">Title</th>
                  <th className="col-status">Status</th>
                  <th className="col-source">Source</th>
                  <th className="col-board">Board</th>
                  <th className="col-when">Date</th>
                  <th className="col-actions"></th>
                </tr>
              </thead>
              <tbody>
                {events.map((event, index) => {
                  const company = event.companyName || event.extractedCompanyName || "Unknown";
                  const title = event.jobTitle || event.extractedJobTitle || "Unknown";
                  const when = event.appliedAt || event.createdAt;
                  const board = jobBoardLabel(event.jobUrl);
                  const rowCanEdit = isAdmin || event.owner.id === currentUserId;
                  return (
                  <tr key={event.id} className={selectedEvent?.id === event.id ? "selected" : ""} onClick={() => void selectEvent(event)}>
                    <td className="col-no faint">{from + index}</td>
                    <td className="col-profile" title={event.owner.email}>
                      <span className="profile-owner">
                        <strong>{profileLabel(event.owner)}</strong>
                      </span>
                    </td>
                    <td className="col-company" title={company}>
                      <span className="cell-main">{company}</span>
                    </td>
                    <td className="col-title" title={event.jobUrl ? `${title}\n${event.jobUrl}` : title}>
                      {event.jobUrl ? (
                        <a className="job-title-link" href={event.jobUrl} target="_blank" rel="noreferrer" onClick={(click) => click.stopPropagation()}>
                          {title}
                        </a>
                      ) : (
                        <span className="job-title-link is-plain">{title}</span>
                      )}
                    </td>
                    <td className="col-status" onClick={(click) => click.stopPropagation()}>
                      {rowCanEdit ? (
                        <StatusSelect
                          value={event.status}
                          onChange={(status) => void updateApplication(event.id, { status })}
                        />
                      ) : <StatusPill status={event.status} />}
                    </td>
                    <td className="col-source">{isCggAutobid(event) ? <span className="badge cgg">CGG Autobid</span> : <span className="badge gray">Other</span>}</td>
                    <td className="col-board">
                      {board ? <BoardIcon name={board} /> : <span className="faint">—</span>}
                    </td>
                    <td className="col-when faint" title={event.appliedAt ? "Applied" : "Added"}>
                      {formatHistoryTimestamp(when)}
                    </td>
                    <td className="col-actions action-cell" onClick={(click) => click.stopPropagation()}>
                      <MaterialCopyButtons event={event} copyApplicationMaterial={copyApplicationMaterial} compact />
                      <ResumeFileActions event={event} downloadResumeFile={downloadResumeFile} downloadingEventId={downloadingEventId} />
                      {rowCanEdit ? (
                        <>
                          <button className="button ghost compact" type="button" onClick={() => openManualEdit(event)}>
                            Edit
                          </button>
                          <button className="button danger compact" type="button" onClick={() => requestDeleteResumeHistory(event)}>
                            Delete
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            {!events.length ? <p className="empty">No resume downloads match the current filters.</p> : null}
          </div>

          <div className="pagination">
            <span>
              {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
            </span>
            <div className="pager">
              <select className="select" style={{ width: "auto" }} value={pageSize} onChange={(event) => void changePageSize(Number(event.target.value))}>
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size} / page
                  </option>
                ))}
              </select>
              <button className="button ghost compact" disabled={page <= 1} onClick={() => void changePage(page - 1)}>
                ← Prev
              </button>
              <span>
                {page} / {Math.max(totalPages, 1)}
              </span>
              <button className="button ghost compact" disabled={page >= totalPages} onClick={() => void changePage(page + 1)}>
                Next →
              </button>
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}

function StatusSelect({ value, onChange }: { value: ApplicationStatus; onChange: (status: ApplicationStatus) => void }) {
  return (
    <select
      aria-label="Application status"
      className={`status-select ${STATUS_CLASS[value]}`}
      value={value}
      onChange={(event) => {
        const status = event.target.value as ApplicationStatus;
        if (status !== value) onChange(status);
      }}
    >
      {APPLICATION_STATUSES.map((status) => (
        <option key={status} value={status}>
          {STATUS_LABELS[status]}
        </option>
      ))}
    </select>
  );
}

function StatusPill({ status }: { status: ApplicationStatus }) {
  return <span className={`badge status-readonly ${STATUS_CLASS[status]}`}>{STATUS_LABELS[status]}</span>;
}

function toDatetimeLocal(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromDatetimeLocal(value: string) {
  return value ? new Date(value).toISOString() : null;
}

type ManualFormState = {
  companyName: string;
  jobTitle: string;
  status: ApplicationStatus;
  appliedAt: string;
  resumeFilename: string;
  jobUrl: string;
  recruiterName: string;
  recruiterEmail: string;
  recruiterPhone: string;
  notes: string;
  jobDescription: string;
};

function manualFormState(event: ResumeEventDto | null): ManualFormState {
  return {
    companyName: event?.companyName || event?.extractedCompanyName || "",
    jobTitle: event?.jobTitle || event?.extractedJobTitle || "",
    status: event?.status || "APPLIED",
    appliedAt: toDatetimeLocal(event?.appliedAt || null),
    resumeFilename: event?.resumeFilename || "",
    jobUrl: event?.jobUrl || "",
    recruiterName: event?.recruiterName || "",
    recruiterEmail: event?.recruiterEmail || "",
    recruiterPhone: event?.recruiterPhone || "",
    notes: event?.notes || "",
    jobDescription: event?.jobDescription || "",
  };
}

function buildManualPayload(state: ManualFormState): ManualResumeEventInput {
  const resumeFilename = state.resumeFilename.trim();
  return {
    companyName: state.companyName.trim(),
    jobTitle: state.jobTitle.trim(),
    status: state.status,
    appliedAt: fromDatetimeLocal(state.appliedAt),
    resumeFilename: resumeFilename || undefined,
    jobUrl: state.jobUrl.trim(),
    recruiterName: state.recruiterName.trim() || null,
    recruiterEmail: state.recruiterEmail.trim() || null,
    recruiterPhone: state.recruiterPhone.trim(),
    notes: state.notes.trim() || null,
    jobDescription: state.jobDescription,
  };
}

const MAX_MANUAL_RESUME_BYTES = 6 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function readResumeFile(file: File): Promise<NonNullable<ManualResumeEventInput["resumeFile"]>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected resume."));
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.slice(result.indexOf(",") + 1);
      if (!base64) {
        reject(new Error("The selected resume is empty."));
        return;
      }
      resolve({
        filename: file.name,
        mimeType: file.type || DOCX_MIME,
        base64,
      });
    };
    reader.readAsDataURL(file);
  });
}

function ManualResumeHistoryForm({
  mode,
  event,
  ownerChoices,
  defaultOwnerId,
  onCancel,
  onCreate,
  onUpdate,
}: {
  mode: "create" | "edit";
  event: ResumeEventDto | null;
  ownerChoices: ProfileSummary[];
  defaultOwnerId?: string;
  onCancel: () => void;
  onCreate: (payload: ManualResumeEventInput) => Promise<void>;
  onUpdate: (id: string, payload: ManualResumeEventInput) => Promise<void>;
}) {
  const [state, setState] = useState<ManualFormState>(() => manualFormState(event));
  const [ownerId, setOwnerId] = useState(defaultOwnerId || ownerChoices[0]?.id || "");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const eventId = event?.id || "";
  const ownerChoiceKey = ownerChoices.map((profile) => profile.id).join(",");

  useEffect(() => {
    setState(manualFormState(event));
    setOwnerId(defaultOwnerId || ownerChoices[0]?.id || "");
    setResumeFile(null);
    setFileError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    // Reset only when the edited row or the available profiles change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultOwnerId, eventId, ownerChoiceKey]);

  function updateField<K extends keyof ManualFormState>(key: K, value: ManualFormState[K]) {
    setState((current) => ({ ...current, [key]: value }));
  }

  async function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setFileError("");
    setSaving(true);
    try {
      const payload = buildManualPayload(state);
      if (resumeFile) payload.resumeFile = await readResumeFile(resumeFile);
      if (mode === "edit" && event) await onUpdate(event.id, payload);
      else {
        if (ownerId) payload.profileId = ownerId;
        await onCreate(payload);
      }
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not attach the selected resume.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel manual-history-panel">
      <div className="card-head">
        <div>
          <h3>{mode === "edit" ? "Edit resume history" : "Add resume history"}</h3>
          <span className="faint">Attach the DOCX used for this tracked role so it can be previewed and downloaded later.</span>
        </div>
        <button className="button ghost compact" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <form className="manual-history-form" onSubmit={submit}>
        {mode === "create" && ownerChoices.length > 1 ? (
          <label className="field">
            Profile
            <select className="select" value={ownerId} onChange={(change) => setOwnerId(change.target.value)}>
              {ownerChoices.map((profile) => (
                <option key={profile.id} value={profile.id}>{profileLabel(profile)}</option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="field">
          Company
          <input className="input" required value={state.companyName} onChange={(change) => updateField("companyName", change.target.value)} />
        </label>
        <label className="field">
          Job title
          <input className="input" required value={state.jobTitle} onChange={(change) => updateField("jobTitle", change.target.value)} />
        </label>
        <label className="field">
          Status
          <select
            className="select"
            value={state.status}
            onChange={(change) => {
              const status = change.target.value as ApplicationStatus;
              setState((current) => ({
                ...current,
                status,
                appliedAt: isAppliedStatus(status) ? current.appliedAt : "",
              }));
            }}
          >
            {APPLICATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Applied at
          <input
            className="input"
            type="datetime-local"
            value={state.appliedAt}
            disabled={!isAppliedStatus(state.status)}
            onChange={(change) => updateField("appliedAt", change.target.value)}
          />
        </label>
        <label className="field">
          Resume file
          <input
            ref={fileInputRef}
            className="input manual-resume-file-input"
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(change) => {
              const file = change.target.files?.[0] || null;
              setFileError("");
              if (file && !file.name.toLowerCase().endsWith(".docx")) {
                setResumeFile(null);
                setFileError("Select a DOCX resume.");
                change.target.value = "";
                return;
              }
              if (file && file.size > MAX_MANUAL_RESUME_BYTES) {
                setResumeFile(null);
                setFileError("Resume file must be 6 MB or smaller.");
                change.target.value = "";
                return;
              }
              setResumeFile(file);
              if (file) updateField("resumeFilename", file.name);
            }}
          />
        </label>
        <label className="field">
          Resume filename
          <input
            className="input"
            placeholder="Generated when left blank"
            value={state.resumeFilename}
            onChange={(change) => updateField("resumeFilename", change.target.value)}
          />
        </label>
        <label className="field">
          Job URL
          <input className="input" placeholder="https://..." value={state.jobUrl} onChange={(change) => updateField("jobUrl", change.target.value)} />
        </label>
        <label className="field">
          Recruiter name
          <input className="input" value={state.recruiterName} onChange={(change) => updateField("recruiterName", change.target.value)} />
        </label>
        <label className="field">
          Recruiter email
          <input className="input" type="email" value={state.recruiterEmail} onChange={(change) => updateField("recruiterEmail", change.target.value)} />
        </label>
        <label className="field">
          Recruiter phone
          <input className="input" value={state.recruiterPhone} onChange={(change) => updateField("recruiterPhone", change.target.value)} />
        </label>
        <label className="field manual-history-wide">
          Notes
          <textarea className="textarea" rows={3} value={state.notes} onChange={(change) => updateField("notes", change.target.value)} />
        </label>
        <label className="field manual-history-wide">
          Job description
          <textarea className="textarea" rows={5} value={state.jobDescription} onChange={(change) => updateField("jobDescription", change.target.value)} />
        </label>
        {fileError ? <p className="error manual-history-wide" role="alert">{fileError}</p> : null}
        <div className="manual-history-actions">
          <button className="button" type="submit" disabled={saving}>
            {saving ? "Saving..." : mode === "edit" ? "Save changes" : "Add history"}
          </button>
          <button className="button ghost" type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

function JobDetailPane({
  event,
  canEdit,
  isLoadingDetail,
  downloadResumeFile,
  downloadingEventId,
  updateApplication,
  openManualEdit,
  requestDeleteResumeHistory,
  copyApplicationMaterial,
  addApplicationEvent,
  editApplicationEvent,
}: {
  event: ResumeEventDto | null;
  canEdit: boolean;
  isLoadingDetail: boolean;
  downloadResumeFile: (event: ResumeEventDto) => Promise<void>;
  downloadingEventId: string | null;
  updateApplication: (id: string, patch: UpdateApplicationInput) => Promise<void>;
  openManualEdit: (event: ResumeEventDto) => void;
  requestDeleteResumeHistory: (event: ResumeEventDto) => void;
  copyApplicationMaterial: (event: ResumeEventDto, mode: "jd" | "resume" | "pack") => Promise<string>;
  addApplicationEvent: (event: ResumeEventDto) => void;
  editApplicationEvent: (event: ResumeEventDto, applicationEvent: ApplicationEventDto) => void;
}) {
  const [recruiterName, setRecruiterName] = useState("");
  const [recruiterEmail, setRecruiterEmail] = useState("");
  const [recruiterPhone, setRecruiterPhone] = useState("");
  const [notes, setNotes] = useState("");
  const eventId = event?.id;

  useEffect(() => {
    setRecruiterName(event?.recruiterName || "");
    setRecruiterEmail(event?.recruiterEmail || "");
    setRecruiterPhone(event?.recruiterPhone || "");
    setNotes(event?.notes || "");
    // Reset local edits only when a different row is selected.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  if (!event) {
    return (
      <div className="detail-pane">
        <p className="empty">Select a row to inspect the event.</p>
      </div>
    );
  }

  const contactDirty =
    recruiterName !== (event.recruiterName || "") ||
    recruiterEmail !== (event.recruiterEmail || "") ||
    recruiterPhone !== (event.recruiterPhone || "");
  const notesDirty = notes !== (event.notes || "");

  return (
    <div className="detail-pane">
      <div className="card-head">
        <div>
          <h3>{event.companyName || event.extractedCompanyName || "Unknown company"}</h3>
          <span className="faint">{event.jobTitle || event.extractedJobTitle || "Unknown title"}</span>
          <span className="profile-detail-owner">Profile: {profileLabel(event.owner)}</span>
          {isLoadingDetail ? <span className="detail-loading">Refreshing from backend...</span> : null}
        </div>
        <div className="detail-actions">
          <MaterialCopyButtons event={event} copyApplicationMaterial={copyApplicationMaterial} />
          <ResumeFileActions event={event} downloadResumeFile={downloadResumeFile} downloadingEventId={downloadingEventId} />
          {canEdit ? (
            <>
              <button className="button ghost compact" type="button" onClick={() => openManualEdit(event)}>
                Edit
              </button>
              <button className="button danger compact" type="button" onClick={() => requestDeleteResumeHistory(event)}>
                Delete
              </button>
            </>
          ) : null}
        </div>
      </div>
      <dl className="detail-rows">
        <div className="detail-row">
          <dt>Status</dt>
          <dd>
            {canEdit
              ? <StatusSelect value={event.status} onChange={(status) => void updateApplication(event.id, { status })} />
              : <StatusPill status={event.status} />}
          </dd>
        </div>
        {event.appliedAt ? (
          <div className="detail-row">
            <dt>Applied</dt>
            <dd>{new Date(event.appliedAt).toLocaleString()}</dd>
          </div>
        ) : null}
        {event.statusUpdatedAt ? (
          <div className="detail-row">
            <dt>Status changed</dt>
            <dd>{new Date(event.statusUpdatedAt).toLocaleString()}</dd>
          </div>
        ) : null}
        <div className="detail-row">
          <dt>Resume</dt>
          <dd className="copy-row">
            <span className="mono">{event.resumeFilename}</span>
            <CopyBtn value={event.resumeFilename} title="Copy filename" />
          </dd>
        </div>
        <div className="detail-row">
          <dt>Stored file</dt>
          <dd>
            {event.hasResumeFile ? (
              <>
                <span className="badge green">stored</span>{" "}
                <span className="faint">
                  {resumeFileTypeLabel(event)} · {formatBytes(event.resumeFileSize)}
                  {event.resumeStoredAt ? ` · ${new Date(event.resumeStoredAt).toLocaleString()}` : ""}
                </span>
              </>
            ) : (
              <span className="badge amber">not stored</span>
            )}
          </dd>
        </div>
        <div className="detail-row">
          <dt>Job URL</dt>
          <dd className="copy-row">
            {event.jobUrl ? (
              <a href={event.jobUrl} target="_blank" rel="noreferrer" className="truncate-url">
                {event.jobUrl}
              </a>
            ) : (
              <span className="faint">Not captured</span>
            )}
            {event.jobUrl ? <CopyBtn value={event.jobUrl} title="Copy URL" /> : null}
          </dd>
        </div>
        <div className="detail-row">
          <dt>Source</dt>
          <dd>{isCggAutobid(event) ? <span className="badge cgg">CGG Autobid</span> : <span className="mono">{event.sourceEvent}</span>}</dd>
        </div>
        <div className="detail-row">
          <dt>Downloaded</dt>
          <dd>{new Date(event.createdAt).toLocaleString()}</dd>
        </div>
        <div className="detail-row">
          <dt>Keywords</dt>
          <dd>
            {event.keywords.length ? (
              <span className="keyword-chips">
                {event.keywords.map((keyword) => (
                  <span className="chip" key={keyword}>
                    {keyword}
                  </span>
                ))}
                <CopyBtn value={event.keywords.join(", ")} title="Copy all keywords" />
              </span>
            ) : (
              <span className="faint">None</span>
            )}
          </dd>
        </div>
      </dl>

      <div className="card-body detail-section">
        <div className="field-head-row">
          <span className="field-label">Job description</span>
          {event.jobDescription ? <CopyBtn value={event.jobDescription} title="Copy job description" /> : null}
        </div>
        <textarea className="textarea" readOnly rows={8} value={event.jobDescription || "No description captured."} />
      </div>

      <ResumePreview
        eventId={event.id}
        available={event.hasResumeFile}
        filename={event.resumeFilename}
        mimeType={event.resumeMimeType}
      />

      <div className="card-body detail-section">
        <div className="detail-section-head">
          <h4>Recruiter contact</h4>
          {canEdit && contactDirty ? (
            <button
              className="button compact"
              type="button"
              onClick={() =>
                void updateApplication(event.id, {
                  recruiterName: recruiterName.trim() || null,
                  recruiterEmail: recruiterEmail.trim() || null,
                  recruiterPhone: recruiterPhone.trim(),
                })
              }
            >
              Save
            </button>
          ) : null}
        </div>
        <div className="form-grid recruiter-grid">
          <label className="field">
            Name
            <div className="copy-input-row">
              <input className="input" readOnly={!canEdit} placeholder="Recruiter name" value={recruiterName} onChange={(change) => setRecruiterName(change.target.value)} />
              <CopyBtn value={recruiterName} title="Copy name" />
            </div>
          </label>
          <label className="field">
            Email
            <div className="copy-input-row">
              <input className="input" readOnly={!canEdit} type="email" placeholder="recruiter@company.com" value={recruiterEmail} onChange={(change) => setRecruiterEmail(change.target.value)} />
              <CopyBtn value={recruiterEmail} title="Copy email" />
            </div>
          </label>
          <label className="field">
            Phone
            <div className="copy-input-row">
              <input className="input" readOnly={!canEdit} placeholder="(555) 123-4567" value={recruiterPhone} onChange={(change) => setRecruiterPhone(change.target.value)} />
              <CopyBtn value={recruiterPhone} title="Copy phone" />
            </div>
          </label>
        </div>
      </div>

      <div className="card-body detail-section">
        <div className="detail-section-head">
          <h4>Notes</h4>
          {canEdit && notesDirty ? (
            <button className="button compact" type="button" onClick={() => void updateApplication(event.id, { notes: notes.trim() || null })}>
              Save
            </button>
          ) : null}
        </div>
        <textarea className="textarea" readOnly={!canEdit} rows={4} placeholder="Salary range, who you spoke to, next steps..." value={notes} onChange={(change) => setNotes(change.target.value)} />
      </div>

      <ApplicationEventsList
        application={event}
        readOnly={!canEdit}
        onAdd={() => addApplicationEvent(event)}
        onEdit={(applicationEvent) => editApplicationEvent(event, applicationEvent)}
      />
    </div>
  );
}

function ApplicationEventsList({
  application,
  readOnly,
  onAdd,
  onEdit,
}: {
  application: ResumeEventDto;
  readOnly: boolean;
  onAdd: () => void;
  onEdit: (event: ApplicationEventDto) => void;
}) {
  const events = [...application.applicationEvents].sort(
    (left, right) => new Date(left.startAt).getTime() - new Date(right.startAt).getTime(),
  );
  return (
    <div className="card-body detail-section">
      <div className="detail-section-head">
        <h4>Events</h4>
        <div className="detail-section-actions">
          <span className="faint">{events.length}</span>
          {!readOnly ? <button className="button secondary compact" type="button" onClick={onAdd}>+ Add event</button> : null}
        </div>
      </div>
      {events.length ? (
        <div className="schedule-detail-list">
          {events.map((event) => (
            <button className="schedule-detail-item application-event-row" type="button" key={event.id} onClick={() => {
              if (!readOnly) onEdit(event);
            }}>
              <span>
                <strong>{event.title}</strong>
                <small>{formatEventType(event.roundType)} · {formatEventType(event.outcome)}</small>
              </span>
              <span>{new Date(event.startAt).toLocaleString()}</span>
              {event.location ? <small>{event.location}</small> : null}
            </button>
          ))}
        </div>
      ) : <p className="faint">No events for this application.</p>}
    </div>
  );
}

function formatEventType(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

function ResumeFileActions({
  event,
  downloadResumeFile,
  downloadingEventId,
}: {
  event: ResumeEventDto;
  downloadResumeFile: (event: ResumeEventDto) => Promise<void>;
  downloadingEventId: string | null;
}) {
  const isDownloading = downloadingEventId === event.id;
  const fileType = resumeFileTypeLabel(event);
  return event.hasResumeFile ? (
    <button
      className="button secondary compact"
      type="button"
      disabled={isDownloading}
      onClick={(click) => {
        click.stopPropagation();
        void downloadResumeFile(event);
      }}
    >
      {isDownloading ? "Downloading..." : `${fileType} ↓`}
    </button>
  ) : (
    <span className="badge gray">not stored</span>
  );
}

function resumeFileTypeLabel(event: Pick<ResumeEventDto, "resumeFilename" | "resumeMimeType">) {
  return event.resumeMimeType === "application/pdf" || /\.pdf$/i.test(event.resumeFilename)
    ? "PDF"
    : "DOCX";
}

function MaterialCopyButtons({
  event,
  copyApplicationMaterial,
  compact = false,
}: {
  event: ResumeEventDto;
  copyApplicationMaterial: (event: ResumeEventDto, mode: "jd" | "resume" | "pack") => Promise<string>;
  compact?: boolean;
}) {
  return (
    <span className="material-copy">
      <MaterialCopyButton label="JD" title="Copy the job description" compact={compact} onCopy={() => copyApplicationMaterial(event, "jd")} />
      <MaterialCopyButton label="Resume" title="Copy the resume text" compact={compact} onCopy={() => copyApplicationMaterial(event, "resume")} />
      <MaterialCopyButton
        label={compact ? "All" : "JD + Resume + Prompt"}
        title="Copy the job description, resume, and this profile's interview prompt"
        compact={compact}
        onCopy={() => copyApplicationMaterial(event, "pack")}
      />
    </span>
  );
}

function MaterialCopyButton({
  label,
  title,
  compact,
  onCopy,
}: {
  label: string;
  title: string;
  compact: boolean;
  onCopy: () => Promise<string>;
}) {
  const [state, setState] = useState<"idle" | "copying" | "copied" | "failed">("idle");

  async function copy(click: MouseEvent<HTMLButtonElement>) {
    click.stopPropagation();
    setState("copying");
    try {
      const text = await onCopy();
      await navigator.clipboard.writeText(text);
      setState("copied");
      window.setTimeout(() => setState("idle"), 1200);
    } catch {
      setState("failed");
      window.setTimeout(() => setState("idle"), 1600);
    }
  }

  const text = state === "copying" ? "…" : state === "copied" ? "Copied" : state === "failed" ? "Missing" : label;
  return (
    <button
      className={`button ghost compact${compact ? " material-copy-compact" : ""}`}
      type="button"
      title={title}
      onClick={(click) => void copy(click)}
    >
      {text}
    </button>
  );
}

function CopyBtn({ value, title }: { value: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleCopy() {
    if (!value) return;
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  }

  return (
    <button
      type="button"
      className={`copy-btn${copied ? " copied" : ""}`}
      title={title || `Copy`}
      onClick={handleCopy}
      aria-label={title || "Copy to clipboard"}
    >
      {copied ? (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="2 8 6 12 14 4" />
        </svg>
      ) : (
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="2" width="9" height="11" rx="1.5" />
          <path d="M2 5h0a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 2 15h6a1.5 1.5 0 0 0 1.5-1.5" />
        </svg>
      )}
    </button>
  );
}

function formatBytes(value: number | null) {
  if (!value) return "File";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

/* ---------------- Extension setup ---------------- */

function ExtensionSetup({
  tokens,
  profiles,
  newExtensionToken,
  createExtensionToken,
  revokeToken,
}: {
  tokens: ExtensionToken[];
  profiles: ProfileSummary[];
  newExtensionToken: string;
  createExtensionToken: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  revokeToken: (id: string) => Promise<void>;
}) {
  const [profileId, setProfileId] = useState(profiles[0]?.id || "");
  const profileKey = profiles.map((profile) => profile.id).join(",");

  useEffect(() => {
    setProfileId((current) => profiles.some((profile) => profile.id === current) ? current : (profiles[0]?.id || ""));
    // Follow the selected profiles without resetting a valid choice on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey]);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1><PixelIcon name="plug" size={40} />Extension Setup</h1>
          <p className="sub">
            Use API URL <strong className="mono">{API_URL}</strong> in the extension settings.
            {profiles.length === 1 ? <> Tokens belong to {profileLabel(profiles[0]!)}.</> : null}
          </p>
        </div>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="card-head">
            <h3>Create extension token</h3>
          </div>
          <form className="card-body form-grid" onSubmit={createExtensionToken}>
            {profiles.length > 1 ? (
              <label className="field">
                Profile
                <select className="select" name="profileId" value={profileId} onChange={(change) => setProfileId(change.target.value)}>
                  {profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>{profileLabel(profile)}</option>
                  ))}
                </select>
              </label>
            ) : (
              <input type="hidden" name="profileId" value={profiles[0]?.id || ""} />
            )}
            <label className="field">
              Token name
              <input className="input" name="name" defaultValue="Chrome Extension" />
            </label>
            <button className="button" type="submit">
              Generate token
            </button>
            {newExtensionToken ? (
              <textarea className="textarea" readOnly value={newExtensionToken} />
            ) : (
              <p className="faint">Generated tokens are shown once. Store one in the extension settings.</p>
            )}
          </form>
        </section>

        <section className="panel">
          <div className="card-head">
            <h3>Existing tokens</h3>
            <span className="faint">{tokens.length}</span>
          </div>
          <div className="row-list">
            {tokens.map((token) => (
              <div className="row-item" key={token.id}>
                <div>
                  <span className="cell-main">{token.name}</span>
                  <span className="cell-sub mono">
                    {profiles.length > 1 && token.owner ? `${token.owner.displayName || token.owner.email} · ` : ""}
                    {token.tokenPrefix}... · created {new Date(token.createdAt).toLocaleDateString()}
                    {token.lastUsedAt ? ` · last used ${new Date(token.lastUsedAt).toLocaleDateString()}` : ""}
                  </span>
                </div>
                {token.revokedAt ? (
                  <span className="badge red">revoked</span>
                ) : (
                  <button className="button danger compact" onClick={() => void revokeToken(token.id)}>
                    Revoke
                  </button>
                )}
              </div>
            ))}
            {!tokens.length ? <p className="empty">No tokens yet.</p> : null}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ---------------- Settings ---------------- */

function Settings({
  sessionUser,
  profiles,
  onSaveInterviewPrompt,
}: {
  sessionUser: AuthUser | null;
  profiles: ProfileSummary[];
  onSaveInterviewPrompt: (interviewPrompt: string, profileId: string) => Promise<void>;
}) {
  const profileKey = profiles.map((profile) => profile.id).join(",");
  const [profileId, setProfileId] = useState(profiles[0]?.id || sessionUser?.id || "");
  const profile = profiles.find((item) => item.id === profileId) || profiles[0] || null;
  const [prompt, setPrompt] = useState(profile?.interviewPrompt || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    setProfileId((current) => profiles.some((item) => item.id === current) ? current : (profiles[0]?.id || ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey]);

  useEffect(() => {
    setPrompt(profile?.interviewPrompt || "");
    setSaved(false);
    setSaveError("");
    // Switching profiles reloads that profile's prompt. A successful save writes the
    // same profile id back, so this does not clear the saved confirmation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSaved(false);
    setSaveError("");
    try {
      await onSaveInterviewPrompt(prompt, profile.id);
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save the interview prompt.");
    } finally {
      setSaving(false);
    }
  }

  const profileName = profile?.displayName || profile?.email || "this account";

  return (
    <div>
      <div className="page-head">
        <div>
          <h1><PixelIcon name="gear" size={40} />Settings</h1>
          <p className="sub">Account and workspace configuration.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="panel">
          <div className="card-head">
            <div>
              <h3>Interview prompt</h3>
              <span className="card-subtitle">Saved for {profileName} and appended when you copy JD + Resume + Prompt.</span>
            </div>
          </div>
          <form className="card-body form-grid" onSubmit={(event) => void save(event)}>
            {profiles.length > 1 ? (
              <label className="field">
                Profile
                <select className="select" value={profile?.id || ""} onChange={(change) => setProfileId(change.target.value)}>
                  {profiles.map((item) => (
                    <option key={item.id} value={item.id}>{profileLabel(item)}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <textarea
              className="textarea"
              rows={8}
              value={prompt}
              placeholder="Instructions you want included after the job description and resume."
              onChange={(change) => {
                setPrompt(change.target.value);
                setSaved(false);
              }}
            />
            <div className="detail-actions">
              <button className="button" type="submit" disabled={!profile || saving || prompt === (profile?.interviewPrompt || "")}>
                {saving ? "Saving…" : "Save prompt"}
              </button>
              {saved ? <span className="faint">Saved for {profileName}.</span> : null}
              {saveError ? <span className="error">{saveError}</span> : null}
            </div>
          </form>
        </section>
        <section className="panel">
          <div className="card-head">
            <h3>Account</h3>
            {profile?.role === "admin" ? <span className="badge green">admin</span> : <span className="badge gray">{profile?.role}</span>}
          </div>
          <dl className="detail-rows">
            <div className="detail-row">
              <dt>Email</dt>
              <dd>{profile?.email}</dd>
            </div>
            <div className="detail-row">
              <dt>Display name</dt>
              <dd>{profile?.displayName || <span className="faint">Not set</span>}</dd>
            </div>
            <div className="detail-row">
              <dt>Role</dt>
              <dd>{profile?.role}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
