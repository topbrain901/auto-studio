import {
  APPLICATION_STATUSES,
  INTERVIEW_OUTCOMES,
  INTERVIEW_ROUND_TYPES,
  type ApplicationStatus,
  type AuthUser,
  type DashboardStatsDto,
  type InterviewOutcome,
  type InterviewRoundDto,
  type InterviewRoundType,
  type ManualResumeEventInput,
  type ResumeEventDto,
  type ResumeEventQuery,
  type UpdateApplicationInput,
} from "@rorex/shared";
import { FormEvent, useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { api, clearAccessToken, logout, type InterviewRoundPayload } from "@/lib/api";
import { BrandLogo } from "@/components/BrandLogo";

type MenuKey = "overview" | "history" | "extension" | "settings";

const STATUS_LABELS: Record<ApplicationStatus, string> = {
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

const ROUND_TYPE_LABELS: Record<InterviewRoundType, string> = {
  SCREENING: "Screening",
  HR: "HR",
  TECHNICAL: "Technical",
  FINAL: "Final",
  OTHER: "Other",
};

const OUTCOME_LABELS: Record<InterviewOutcome, string> = {
  PENDING: "Pending",
  PASSED: "Passed",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

const OUTCOME_CLASS: Record<InterviewOutcome, string> = {
  PENDING: "gray",
  PASSED: "green",
  FAILED: "red",
  CANCELLED: "amber",
};

type SavedFilter = { id: string; name: string; filters: Partial<ResumeEventQuery> };
type ExtensionToken = {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};
type ManualEditorState =
  | { mode: "create" }
  | { mode: "edit"; event: ResumeEventDto };

const initialFilters: Partial<ResumeEventQuery> = {
  q: "",
  company: "",
  title: "",
  keyword: "",
  status: undefined,
  hasPhone: undefined,
  sort: "newest",
  page: 1,
  pageSize: 50,
};

const PAGE_SIZES = [25, 50, 100];

const NAV_ITEMS: Array<[MenuKey, string, string, string]> = [
  ["overview", "Overview", "▦", "/dashboard/overview"],
  ["history", "Resume History", "≡", "/dashboard/history"],
  ["extension", "Extension", "⇄", "/dashboard/extension"],
  ["settings", "Settings", "⚙", "/dashboard/settings"],
];

export function DashboardClient() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);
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
  const [loading, setLoading] = useState(true);
  const [manualEditor, setManualEditor] = useState<ManualEditorState | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ResumeEventDto | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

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
      const [me, nextStats, eventResult, filterResult, tokenResult] = await Promise.all([
        api.me(),
        api.stats(),
        api.events(nextFilters),
        api.savedFilters(),
        api.extensionTokens(),
      ]);
      setUser(me.user);
      setStats(nextStats);
      setEvents(eventResult.events);
      setTotal(eventResult.total);
      setTotalPages(eventResult.totalPages);
      setSavedFilters(filterResult.filters);
      setTokens(tokenResult.tokens);
      setSelectedEvent((current) => {
        const matching = current ? eventResult.events.find((row) => row.id === current.id) : null;
        return matching ?? eventResult.events[0] ?? null;
      });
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
      const result = await api.events(nextFilters);
      setEvents(result.events);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setSelectedEvent((current) => {
        const matching = current ? result.events.find((row) => row.id === current.id) : null;
        return matching ?? result.events[0] ?? null;
      });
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

  async function selectResumeEvent(row: ResumeEventDto) {
    setError("");
    setSelectedEvent(row);
    setLoadingDetailId(row.id);
    try {
      const { event } = await api.event(row.id);
      replaceEvent(event);
      setSelectedEvent(event);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to load resume history details.");
    } finally {
      setLoadingDetailId((current) => (current === row.id ? null : current));
    }
  }

  async function refreshStats() {
    try {
      setStats(await api.stats());
    } catch {
      // stats refresh is best-effort after inline updates
    }
  }

  async function updateApplication(id: string, patch: UpdateApplicationInput) {
    setError("");
    try {
      const { event } = await api.updateEvent(id, patch);
      replaceEvent(event);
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
      const pageSize = filters.pageSize || 50;
      const nextTotal = Math.max(0, total - 1);
      const nextPage = Math.min(filters.page || 1, Math.max(1, Math.ceil(nextTotal / pageSize)));
      const nextFilters = { ...filters, page: nextPage };
      setFilters(nextFilters);
      await loadEvents(nextFilters);
      setManualEditor((current) => (current?.mode === "edit" && current.event.id === id ? null : current));
      setDeleteCandidate(null);
      void refreshStats();
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to delete resume history.");
    } finally {
      setDeletingEventId(null);
    }
  }

  function requestDeleteResumeHistory(event: ResumeEventDto) {
    setDeleteCandidate(event);
  }

  async function addInterviewRound(eventId: string, payload: InterviewRoundPayload) {
    setError("");
    try {
      const { event } = await api.createInterviewRound(eventId, payload);
      replaceEvent(event);
      void refreshStats();
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to add interview round.");
    }
  }

  async function updateInterviewRound(eventId: string, roundId: string, payload: Partial<InterviewRoundPayload>) {
    setError("");
    try {
      const { event } = await api.updateInterviewRound(eventId, roundId, payload);
      replaceEvent(event);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to update interview round.");
    }
  }

  async function deleteInterviewRound(eventId: string, roundId: string) {
    setError("");
    try {
      const { event } = await api.deleteInterviewRound(eventId, roundId);
      replaceEvent(event);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : "Failed to delete interview round.");
    }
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
    const result = await api.createExtensionToken(String(form.get("name") || "Chrome Extension"));
    setNewExtensionToken(result.token);
    const tokenResult = await api.extensionTokens();
    setTokens(tokenResult.tokens);
    formElement.reset();
  }

  async function downloadResumeFile(event: ResumeEventDto) {
    setDownloadError("");
    if (!event.hasResumeFile) {
      setDownloadError("This resume was synced before file storage was enabled. Re-download it from the extension to store the DOCX.");
      return;
    }

    setDownloadingEventId(event.id);
    try {
      const { blob, filename } = await api.downloadResumeFile(event.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename || event.resumeFilename || "resume.docx";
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
          <p className="muted">Loading Rorex dashboard...</p>
        </main>
      </div>
    );
  }

  const initials = (user?.displayName || user?.email || "?").slice(0, 2);

  return (
    <div className="shell">
      <header className="topbar">
        <BrandLogo />
        <span className="spacer" />
        <span className="user-chip">
          <span className="avatar">{initials}</span>
          {user?.email}
        </span>
        <button className="button ghost compact" onClick={signOut}>
          Sign out
        </button>
      </header>

      <aside className="sidebar">
        <p className="section-label">Workspace</p>
        {NAV_ITEMS.map(([key, label, icon, path]) => (
          <NavLink key={key} className={({ isActive }) => `nav-button ${isActive ? "active" : ""}`} to={path}>
            <span className="nav-icon">{icon}</span>
            <span className="nav-text">{label}</span>
          </NavLink>
        ))}
      </aside>

      <main className="main">
        {error ? <p className="error">{error}</p> : null}
        {downloadError ? <p className="error">{downloadError}</p> : null}
        <Routes>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<Overview stats={stats} openHistory={() => navigate("/dashboard/history")} />} />
          <Route
            path="history"
            element={
              <History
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
                updateApplication={updateApplication}
                manualEditor={manualEditor}
                openManualCreate={() => setManualEditor({ mode: "create" })}
                openManualEdit={(event) => setManualEditor({ mode: "edit", event })}
                closeManualEditor={() => setManualEditor(null)}
                createManualHistory={createManualHistory}
                updateManualHistory={updateManualHistory}
                requestDeleteResumeHistory={requestDeleteResumeHistory}
                addInterviewRound={addInterviewRound}
                updateInterviewRound={updateInterviewRound}
                deleteInterviewRound={deleteInterviewRound}
              />
            }
          />
          <Route
            path="extension"
            element={
              <ExtensionSetup
                tokens={tokens}
                newExtensionToken={newExtensionToken}
                createExtensionToken={createExtensionToken}
                revokeToken={async (id) => {
                  await api.revokeExtensionToken(id);
                  const result = await api.extensionTokens();
                  setTokens(result.tokens);
                }}
              />
            }
          />
          <Route path="settings" element={<Settings user={user} />} />
          <Route path="*" element={<Navigate to="overview" replace />} />
        </Routes>
      </main>
      {deleteCandidate ? (
        <ConfirmDeleteModal
          event={deleteCandidate}
          isDeleting={deletingEventId === deleteCandidate.id}
          onCancel={() => setDeleteCandidate(null)}
          onConfirm={() => void deleteResumeHistory(deleteCandidate.id)}
        />
      ) : null}
    </div>
  );
}

/* ---------------- Overview ---------------- */

function Overview({ stats, openHistory }: { stats: DashboardStatsDto | null; openHistory: () => void }) {
  if (!stats) return <p className="muted">No dashboard data yet.</p>;

  const phoneRate = stats.totalEvents ? Math.round((stats.withRecruiterPhone / stats.totalEvents) * 100) : 0;
  const maxDaily = Math.max(1, ...stats.dailyActivity.map((row) => row.count));
  const maxWeekly = Math.max(1, ...stats.weeklyActivity.map((row) => row.count));
  const maxCompany = Math.max(1, ...stats.topCompanies.map((row) => row.count));
  const maxTitle = Math.max(1, ...stats.topTitles.map((row) => row.count));

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p className="sub">Resume sync activity across all connected extensions.</p>
        </div>
        <button className="button secondary compact" onClick={openHistory}>
          View full history →
        </button>
      </div>

      <div className="kpi-row">
        <Kpi label="Applied today" value={stats.eventsToday} hint="Since midnight" />
        <Kpi label="This week" value={stats.eventsThisWeek} hint="Week to date" />
        <Kpi label="This month" value={stats.eventsThisMonth} hint="Month to date" />
        <Kpi label="Avg / day" value={stats.avgPerDay} hint="Last 14 days" />
        <Kpi label="Total resumes" value={stats.totalEvents} hint="All time" />
        <Kpi label="In interviews" value={stats.statusCounts.SCREENING + stats.statusCounts.HR_CALL + stats.statusCounts.TECHNICAL + stats.statusCounts.FINAL} hint="Active rounds" />
        <Kpi label="Offers" value={stats.statusCounts.OFFER} hint="All time" />
        <Kpi label="With recruiter phone" value={stats.withRecruiterPhone} hint={`${phoneRate}% of total`} />
      </div>

      <div className="overview-grid">
        <div className="stack">
          <section className="panel">
            <div className="card-head">
              <h3>Daily activity</h3>
              <span className="faint">Last {stats.dailyActivity.length} days</span>
            </div>
            {stats.dailyActivity.some((row) => row.count > 0) ? (
              <div className="bars">
                {stats.dailyActivity.map((row) => (
                  <div className="bar-col" key={row.day}>
                    <span className="bar-value">{row.count}</span>
                    <span className="bar" style={{ height: `${Math.max(4, (row.count / maxDaily) * 100)}%` }} />
                    <span className="bar-label">{row.day.slice(5)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty">No applications in the last {stats.dailyActivity.length} days.</p>
            )}
          </section>

          <section className="panel">
            <div className="card-head">
              <h3>Weekly activity</h3>
              <span className="faint">{stats.weeklyActivity.length} weeks</span>
            </div>
            {stats.weeklyActivity.length ? (
              <div className="bars">
                {stats.weeklyActivity.map((row) => (
                  <div className="bar-col" key={row.week}>
                    <span className="bar-value">{row.count}</span>
                    <span className="bar" style={{ height: `${Math.max(4, (row.count / maxWeekly) * 100)}%` }} />
                    <span className="bar-label">{row.week}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty">No activity recorded yet.</p>
            )}
          </section>

          <section className="panel">
            <div className="card-head">
              <h3>Recent events</h3>
              <span className="faint">{stats.recentEvents.length} shown</span>
            </div>
            <div className="card-body flush table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Title</th>
                    <th>Phone</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentEvents.map((event) => (
                    <tr key={event.id} onClick={openHistory}>
                      <td className="cell-main">{event.companyName || event.extractedCompanyName || "Unknown"}</td>
                      <td>{event.jobTitle || event.extractedJobTitle || "Unknown"}</td>
                      <td>{event.recruiterPhone ? <span className="badge green">{event.recruiterPhone}</span> : <span className="badge gray">none</span>}</td>
                      <td className="faint">{new Date(event.createdAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!stats.recentEvents.length ? <p className="empty">No events synced yet.</p> : null}
            </div>
          </section>
        </div>

        <div className="stack">
          <PipelineCard statusCounts={stats.statusCounts} />
          <RankCard title="Top companies" rows={stats.topCompanies.map((row) => [row.companyName, row.count] as [string, number])} max={maxCompany} />
          <RankCard title="Top titles" rows={stats.topTitles.map((row) => [row.jobTitle, row.count] as [string, number])} max={maxTitle} />
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="panel kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value.toLocaleString()}</span>
      {hint ? <span className="kpi-hint">{hint}</span> : null}
    </div>
  );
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

function PipelineCard({ statusCounts }: { statusCounts: Record<ApplicationStatus, number> }) {
  const max = Math.max(1, ...APPLICATION_STATUSES.map((status) => statusCounts[status]));
  return (
    <section className="panel">
      <div className="card-head">
        <h3>Application pipeline</h3>
      </div>
      <div className="rank-list">
        {APPLICATION_STATUSES.map((status) => (
          <div className="rank-row" key={status}>
            <span className="rank-name">
              <span className={`badge ${STATUS_CLASS[status]}`}>{STATUS_LABELS[status]}</span>
            </span>
            <span className="mono">{statusCounts[status]}</span>
            <span className="rank-bar">
              <i style={{ width: `${(statusCounts[status] / max) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function RankCard({ title, rows, max }: { title: string; rows: Array<[string, number]>; max: number }) {
  return (
    <section className="panel">
      <div className="card-head">
        <h3>{title}</h3>
      </div>
      <div className="rank-list">
        {rows.length ? (
          rows.map(([label, count]) => (
            <div className="rank-row" key={label}>
              <span className="rank-name">{label || "Unknown"}</span>
              <span className="mono">{count}</span>
              <span className="rank-bar">
                <i style={{ width: `${(count / max) * 100}%` }} />
              </span>
            </div>
          ))
        ) : (
          <p className="empty">No data yet.</p>
        )}
      </div>
    </section>
  );
}

/* ---------------- History (master-detail) ---------------- */

function History({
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
  updateApplication,
  manualEditor,
  openManualCreate,
  openManualEdit,
  closeManualEditor,
  createManualHistory,
  updateManualHistory,
  requestDeleteResumeHistory,
  addInterviewRound,
  updateInterviewRound,
  deleteInterviewRound,
}: {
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
  updateApplication: (id: string, patch: UpdateApplicationInput) => Promise<void>;
  manualEditor: ManualEditorState | null;
  openManualCreate: () => void;
  openManualEdit: (event: ResumeEventDto) => void;
  closeManualEditor: () => void;
  createManualHistory: (payload: ManualResumeEventInput) => Promise<void>;
  updateManualHistory: (id: string, payload: ManualResumeEventInput) => Promise<void>;
  requestDeleteResumeHistory: (event: ResumeEventDto) => void;
  addInterviewRound: (eventId: string, payload: InterviewRoundPayload) => Promise<void>;
  updateInterviewRound: (eventId: string, roundId: string, payload: Partial<InterviewRoundPayload>) => Promise<void>;
  deleteInterviewRound: (eventId: string, roundId: string) => Promise<void>;
}) {
  const page = filters.page || 1;
  const pageSize = filters.pageSize || 50;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Resume History</h1>
          <p className="sub">
            {total.toLocaleString()} synced downloads{savedFilters.length ? ` · ${savedFilters.length} saved filters` : ""}
          </p>
        </div>
        <div className="history-head-actions">
          <button className="button compact" type="button" onClick={openManualCreate}>
            + Add history
          </button>
          <form className="saved-filter-form" onSubmit={saveCurrentFilter}>
            {savedFilters.map((saved) => (
              <button key={saved.id} type="button" className="button ghost compact" onClick={() => void applySavedFilter(saved)}>
                {saved.name}
              </button>
            ))}
            <input className="input" style={{ width: 140 }} name="name" placeholder="Save filter as..." required />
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
          onCancel={closeManualEditor}
          onCreate={createManualHistory}
          onUpdate={updateManualHistory}
        />
      ) : null}

      <div className="split">
        <section className="panel">
          <form className="toolbar" onSubmit={applyFilters}>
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
            <label className="field narrow">
              Phone
              <select className="select" value={String(filters.hasPhone ?? "")} onChange={(event) => setFilters({ ...filters, hasPhone: event.target.value === "" ? undefined : event.target.value === "true" })}>
                <option value="">Any</option>
                <option value="true">Has phone</option>
                <option value="false">No phone</option>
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
          </form>

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>No</th>
                  <th>Company</th>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Phone</th>
                  <th>File</th>
                  <th>Date</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {events.map((event, index) => (
                  <tr key={event.id} className={selectedEvent?.id === event.id ? "selected" : ""} onClick={() => void selectEvent(event)}>
                    <td className="faint">{from + index}</td>
                    <td>
                      <span className="cell-main">{event.companyName || event.extractedCompanyName || "Unknown"}</span>
                    </td>
                    <td>{event.jobTitle || event.extractedJobTitle || "Unknown"}</td>
                    <td onClick={(click) => click.stopPropagation()}>
                      <StatusSelect
                        value={event.status}
                        onChange={(status) => void updateApplication(event.id, { status })}
                      />
                    </td>
                    <td>{event.recruiterPhone ? <span className="badge green">{event.recruiterPhone}</span> : <span className="badge gray">—</span>}</td>
                    <td title={event.resumeFilename}>
                      <span className="mono">{event.resumeFilename}</span>
                    </td>
                    <td className="faint">{new Date(event.createdAt).toLocaleDateString()}</td>
                    <td className="action-cell" onClick={(click) => click.stopPropagation()}>
                      <ResumeFileActions event={event} downloadResumeFile={downloadResumeFile} downloadingEventId={downloadingEventId} />
                      <button className="button ghost compact" type="button" onClick={() => openManualEdit(event)}>
                        Edit
                      </button>
                      <button className="button danger compact" type="button" onClick={() => requestDeleteResumeHistory(event)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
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

        <JobDetailPane
          event={selectedEvent}
          isLoadingDetail={!!selectedEvent && loadingDetailId === selectedEvent.id}
          downloadResumeFile={downloadResumeFile}
          downloadingEventId={downloadingEventId}
          updateApplication={updateApplication}
          openManualEdit={openManualEdit}
          requestDeleteResumeHistory={requestDeleteResumeHistory}
          addInterviewRound={addInterviewRound}
          updateInterviewRound={updateInterviewRound}
          deleteInterviewRound={deleteInterviewRound}
        />
      </div>
    </div>
  );
}

function StatusSelect({ value, onChange }: { value: ApplicationStatus; onChange: (status: ApplicationStatus) => void }) {
  return (
    <select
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

function ManualResumeHistoryForm({
  mode,
  event,
  onCancel,
  onCreate,
  onUpdate,
}: {
  mode: "create" | "edit";
  event: ResumeEventDto | null;
  onCancel: () => void;
  onCreate: (payload: ManualResumeEventInput) => Promise<void>;
  onUpdate: (id: string, payload: ManualResumeEventInput) => Promise<void>;
}) {
  const [state, setState] = useState<ManualFormState>(() => manualFormState(event));
  const [saving, setSaving] = useState(false);
  const eventId = event?.id || "";

  useEffect(() => {
    setState(manualFormState(event));
  }, [eventId]);

  function updateField<K extends keyof ManualFormState>(key: K, value: ManualFormState[K]) {
    setState((current) => ({ ...current, [key]: value }));
  }

  async function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setSaving(true);
    try {
      const payload = buildManualPayload(state);
      if (mode === "edit" && event) await onUpdate(event.id, payload);
      else await onCreate(payload);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel manual-history-panel">
      <div className="card-head">
        <div>
          <h3>{mode === "edit" ? "Edit resume history" : "Add resume history"}</h3>
          <span className="faint">Manual records are stored without a DOCX file unless one was synced from the extension.</span>
        </div>
        <button className="button ghost compact" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <form className="manual-history-form" onSubmit={submit}>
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
          <select className="select" value={state.status} onChange={(change) => updateField("status", change.target.value as ApplicationStatus)}>
            {APPLICATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Applied at
          <input className="input" type="datetime-local" value={state.appliedAt} onChange={(change) => updateField("appliedAt", change.target.value)} />
        </label>
        <label className="field">
          Resume filename
          <input className="input" placeholder="Optional" value={state.resumeFilename} onChange={(change) => updateField("resumeFilename", change.target.value)} />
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
  isLoadingDetail,
  downloadResumeFile,
  downloadingEventId,
  updateApplication,
  openManualEdit,
  requestDeleteResumeHistory,
  addInterviewRound,
  updateInterviewRound,
  deleteInterviewRound,
}: {
  event: ResumeEventDto | null;
  isLoadingDetail: boolean;
  downloadResumeFile: (event: ResumeEventDto) => Promise<void>;
  downloadingEventId: string | null;
  updateApplication: (id: string, patch: UpdateApplicationInput) => Promise<void>;
  openManualEdit: (event: ResumeEventDto) => void;
  requestDeleteResumeHistory: (event: ResumeEventDto) => void;
  addInterviewRound: (eventId: string, payload: InterviewRoundPayload) => Promise<void>;
  updateInterviewRound: (eventId: string, roundId: string, payload: Partial<InterviewRoundPayload>) => Promise<void>;
  deleteInterviewRound: (eventId: string, roundId: string) => Promise<void>;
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
      <aside className="panel detail-pane">
        <p className="empty">Select a row to inspect the event.</p>
      </aside>
    );
  }

  const contactDirty =
    recruiterName !== (event.recruiterName || "") ||
    recruiterEmail !== (event.recruiterEmail || "") ||
    recruiterPhone !== (event.recruiterPhone || "");
  const notesDirty = notes !== (event.notes || "");

  return (
    <aside className="panel detail-pane">
      <div className="card-head">
        <div>
          <h3>{event.companyName || event.extractedCompanyName || "Unknown company"}</h3>
          <span className="faint">{event.jobTitle || event.extractedJobTitle || "Unknown title"}</span>
          {isLoadingDetail ? <span className="detail-loading">Refreshing from backend...</span> : null}
        </div>
        <div className="detail-actions">
          <ResumeFileActions event={event} downloadResumeFile={downloadResumeFile} downloadingEventId={downloadingEventId} />
          <button className="button ghost compact" type="button" onClick={() => openManualEdit(event)}>
            Edit
          </button>
          <button className="button danger compact" type="button" onClick={() => requestDeleteResumeHistory(event)}>
            Delete
          </button>
        </div>
      </div>
      <dl className="detail-rows">
        <div className="detail-row">
          <dt>Status</dt>
          <dd>
            <StatusSelect value={event.status} onChange={(status) => void updateApplication(event.id, { status })} />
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
                  {formatBytes(event.resumeFileSize)}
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
          <dd className="mono">{event.sourceEvent}</dd>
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
        <div className="detail-section-head">
          <h4>Recruiter contact</h4>
          {contactDirty ? (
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
        <div className="form-grid">
          <label className="field">
            Name
            <div className="copy-input-row">
              <input className="input" placeholder="Recruiter name" value={recruiterName} onChange={(change) => setRecruiterName(change.target.value)} />
              <CopyBtn value={recruiterName} title="Copy name" />
            </div>
          </label>
          <label className="field">
            Email
            <div className="copy-input-row">
              <input className="input" type="email" placeholder="recruiter@company.com" value={recruiterEmail} onChange={(change) => setRecruiterEmail(change.target.value)} />
              <CopyBtn value={recruiterEmail} title="Copy email" />
            </div>
          </label>
          <label className="field">
            Phone
            <div className="copy-input-row">
              <input className="input" placeholder="(555) 123-4567" value={recruiterPhone} onChange={(change) => setRecruiterPhone(change.target.value)} />
              <CopyBtn value={recruiterPhone} title="Copy phone" />
            </div>
          </label>
        </div>
      </div>

      <div className="card-body detail-section">
        <div className="detail-section-head">
          <h4>Notes</h4>
          {notesDirty ? (
            <button className="button compact" type="button" onClick={() => void updateApplication(event.id, { notes: notes.trim() || null })}>
              Save
            </button>
          ) : null}
        </div>
        <textarea className="textarea" rows={4} placeholder="Salary range, who you spoke to, next steps..." value={notes} onChange={(change) => setNotes(change.target.value)} />
      </div>

      <InterviewRounds
        key={event.id}
        event={event}
        addInterviewRound={addInterviewRound}
        updateInterviewRound={updateInterviewRound}
        deleteInterviewRound={deleteInterviewRound}
      />

      <div className="card-body">
        <div className="field-head-row">
          <span className="field-label">Job description</span>
          {event.jobDescription ? <CopyBtn value={event.jobDescription} title="Copy job description" /> : null}
        </div>
        <textarea className="textarea" readOnly rows={8} value={event.jobDescription || "No description captured."} />
      </div>
    </aside>
  );
}

function InterviewRounds({
  event,
  addInterviewRound,
  updateInterviewRound,
  deleteInterviewRound,
}: {
  event: ResumeEventDto;
  addInterviewRound: (eventId: string, payload: InterviewRoundPayload) => Promise<void>;
  updateInterviewRound: (eventId: string, roundId: string, payload: Partial<InterviewRoundPayload>) => Promise<void>;
  deleteInterviewRound: (eventId: string, roundId: string) => Promise<void>;
}) {
  const [newRoundType, setNewRoundType] = useState<InterviewRoundType>("SCREENING");
  const [newScheduledAt, setNewScheduledAt] = useState("");
  const [adding, setAdding] = useState(false);

  async function submitNewRound(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault();
    setAdding(true);
    try {
      await addInterviewRound(event.id, {
        roundType: newRoundType,
        scheduledAt: fromDatetimeLocal(newScheduledAt),
      });
      setNewScheduledAt("");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="card-body detail-section">
      <div className="detail-section-head">
        <h4>Interview rounds</h4>
        <span className="faint">{event.interviewRounds.length}</span>
      </div>

      {event.interviewRounds.length ? (
        <div className="rounds-list">
          {event.interviewRounds.map((round) => (
            <InterviewRoundRow
              key={round.id}
              round={round}
              updateRound={(payload) => void updateInterviewRound(event.id, round.id, payload)}
              deleteRound={() => void deleteInterviewRound(event.id, round.id)}
            />
          ))}
        </div>
      ) : (
        <p className="faint">No interview rounds tracked yet.</p>
      )}

      <form className="round-form" onSubmit={submitNewRound}>
        <select className="select" value={newRoundType} onChange={(change) => setNewRoundType(change.target.value as InterviewRoundType)}>
          {INTERVIEW_ROUND_TYPES.map((roundType) => (
            <option key={roundType} value={roundType}>
              {ROUND_TYPE_LABELS[roundType]}
            </option>
          ))}
        </select>
        <input className="input" type="datetime-local" value={newScheduledAt} onChange={(change) => setNewScheduledAt(change.target.value)} />
        <button className="button secondary compact" type="submit" disabled={adding}>
          {adding ? "Adding..." : "+ Add round"}
        </button>
      </form>
    </div>
  );
}

function InterviewRoundRow({
  round,
  updateRound,
  deleteRound,
}: {
  round: InterviewRoundDto;
  updateRound: (payload: Partial<InterviewRoundPayload>) => void;
  deleteRound: () => void;
}) {
  const [roundNotes, setRoundNotes] = useState(round.notes || "");

  useEffect(() => {
    setRoundNotes(round.notes || "");
  }, [round.id, round.notes]);

  return (
    <div className="round-item">
      <div className="round-item-head">
        <select className="select round-type" value={round.roundType} onChange={(change) => updateRound({ roundType: change.target.value as InterviewRoundType })}>
          {INTERVIEW_ROUND_TYPES.map((roundType) => (
            <option key={roundType} value={roundType}>
              {ROUND_TYPE_LABELS[roundType]}
            </option>
          ))}
        </select>
        <select className="select round-outcome" value={round.outcome} onChange={(change) => updateRound({ outcome: change.target.value as InterviewOutcome })}>
          {INTERVIEW_OUTCOMES.map((outcome) => (
            <option key={outcome} value={outcome}>
              {OUTCOME_LABELS[outcome]}
            </option>
          ))}
        </select>
        <button className="button danger compact" type="button" onClick={deleteRound} title="Delete round">
          ✕
        </button>
      </div>
      <div className="round-item-body">
        <input
          className="input"
          type="datetime-local"
          value={toDatetimeLocal(round.scheduledAt)}
          onChange={(change) => updateRound({ scheduledAt: fromDatetimeLocal(change.target.value) })}
        />
        <input
          className="input"
          placeholder="Round notes..."
          value={roundNotes}
          onChange={(change) => setRoundNotes(change.target.value)}
          onBlur={() => {
            if (roundNotes !== (round.notes || "")) updateRound({ notes: roundNotes.trim() || null });
          }}
        />
      </div>
      <span className="cell-sub">
        <span className={`badge ${OUTCOME_CLASS[round.outcome]}`}>{OUTCOME_LABELS[round.outcome]}</span>
        {round.scheduledAt ? ` ${new Date(round.scheduledAt).toLocaleString()}` : " Not scheduled"}
      </span>
    </div>
  );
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
      {isDownloading ? "Downloading..." : "DOCX ↓"}
    </button>
  ) : (
    <span className="badge gray">not stored</span>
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
  newExtensionToken,
  createExtensionToken,
  revokeToken,
}: {
  tokens: ExtensionToken[];
  newExtensionToken: string;
  createExtensionToken: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  revokeToken: (id: string) => Promise<void>;
}) {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Extension Setup</h1>
          <p className="sub">
            Use API URL <strong className="mono">{import.meta.env.VITE_API_URL || "http://192.168.71.133:4001"}</strong> in the extension settings.
          </p>
        </div>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="card-head">
            <h3>Create extension token</h3>
          </div>
          <form className="card-body form-grid" onSubmit={createExtensionToken}>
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

function Settings({ user }: { user: AuthUser | null }) {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="sub">Account and workspace configuration.</p>
        </div>
      </div>
      <section className="panel" style={{ maxWidth: 560 }}>
        <div className="card-head">
          <h3>Account</h3>
          {user?.role === "admin" ? <span className="badge green">admin</span> : <span className="badge gray">{user?.role}</span>}
        </div>
        <dl className="detail-rows">
          <div className="detail-row">
            <dt>Email</dt>
            <dd>{user?.email}</dd>
          </div>
          <div className="detail-row">
            <dt>Display name</dt>
            <dd>{user?.displayName || <span className="faint">Not set</span>}</dd>
          </div>
          <div className="detail-row">
            <dt>Role</dt>
            <dd>{user?.role}</dd>
          </div>
        </dl>
        {user?.role === "admin" ? (
          <div className="card-body">
            <p className="faint">Admin user management can be expanded from this protected area.</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
