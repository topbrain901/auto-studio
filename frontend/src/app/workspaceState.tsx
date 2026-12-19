import {
  formatInterviewPack,
  type ApplicationStatus,
  type AuthUser,
  type DashboardStatsDto,
  type ManualResumeEventInput,
  type ProfileSummary,
  type ResumeEventDto,
  type ResumeEventQuery,
  type UpdateApplicationInput,
} from "@rorex/shared";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  api,
  clearAccessToken,
  logout,
  resumeDownloadFilename,
  type ApplicationEventDto,
} from "@/lib/api";
import { historyCsv } from "@/lib/historyCsv";
import { downloadBlob, todayStamp } from "@/lib/format";

export type SavedFilter = { id: string; name: string; filters: Partial<ResumeEventQuery> };
export type ExtensionToken = {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  userId?: string;
  owner?: { id: string; email: string; displayName: string | null };
};
export type ManualEditorState = { mode: "create" } | { mode: "edit"; event: ResumeEventDto };
export type CopyMode = "jd" | "resume" | "pack";
export type ExportKind = "csv" | "urls" | "companies";

export const initialFilters: Partial<ResumeEventQuery> = {
  q: "",
  company: "",
  title: "",
  jobUrl: "",
  keyword: "",
  sourceEvent: undefined,
  status: undefined,
  hasPhone: undefined,
  dateFrom: "",
  dateTo: "",
  sort: "newest",
  page: 1,
  pageSize: 50,
};

const PROFILE_SELECTION_KEY = "rorex_selected_profiles";

function profileQuery(ids: string[], profiles: ProfileSummary[]) {
  return profiles.length > 0 && ids.length === profiles.length ? "all" : ids.join(",");
}

function storedProfileSelection(profiles: ProfileSummary[], currentUserId: string) {
  const defaultSelection = profiles.some((profile) => profile.id === currentUserId)
    ? [currentUserId]
    : profiles.map((profile) => profile.id);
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

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function useWorkspaceState() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [stats, setStats] = useState<DashboardStatsDto | null>(null);
  const [events, setEvents] = useState<ResumeEventDto[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [listLoading, setListLoading] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<ResumeEventDto | null>(null);
  const [filters, setFilters] = useState<Partial<ResumeEventQuery>>(initialFilters);
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [tokens, setTokens] = useState<ExtensionToken[]>([]);
  const [newExtensionToken, setNewExtensionToken] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [downloadingEventId, setDownloadingEventId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [loading, setLoading] = useState(true);
  const [manualEditor, setManualEditor] = useState<ManualEditorState | null>(null);
  const [eventEditor, setEventEditor] = useState<{
    application: ResumeEventDto;
    applicationEvent?: ApplicationEventDto;
  } | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ResumeEventDto | null>(null);
  const [boardRefreshToken, setBoardRefreshToken] = useState(0);
  const detailRequestRef = useRef<string | null>(null);

  const profileIds = profileQuery(selectedProfileIds, profiles);
  const isAdmin = user?.role === "admin";
  const managedProfiles = profiles.filter((profile) => selectedProfileIds.includes(profile.id));
  const canEdit = isAdmin || (managedProfiles.length === 1 && managedProfiles[0]?.id === user?.id);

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
      const [me, profileResult] = await Promise.all([api.me(), api.profiles()]);
      const nextSelection = storedProfileSelection(profileResult.profiles, me.user.id);
      const selected = profileQuery(nextSelection, profileResult.profiles);
      const [nextStats, eventResult, filterResult, tokenResult] = await Promise.all([
        api.stats(selected),
        api.events({ ...nextFilters, profileIds: selected }),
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
      setError(errorMessage(err, "Failed to load your workspace."));
    } finally {
      setLoading(false);
    }
  }

  async function loadEvents(nextFilters: Partial<ResumeEventQuery>) {
    setError("");
    setListLoading(true);
    try {
      const result = await api.events({ ...nextFilters, profileIds });
      setEvents(result.events);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setSelectedEvent((current) => current ? result.events.find((row) => row.id === current.id) ?? current : null);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(errorMessage(err, "Failed to load applications."));
    } finally {
      setListLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // Load once on mount; later loads are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function applyFilters(next: Partial<ResumeEventQuery> = filters) {
    const nextFilters = { ...next, page: 1 };
    setFilters(nextFilters);
    await loadEvents(nextFilters);
  }

  async function resetFilters() {
    await applyFilters({ ...initialFilters, pageSize: filters.pageSize });
  }

  async function searchHistory(q: string) {
    navigate("/dashboard/history");
    await applyFilters({ ...initialFilters, q, pageSize: filters.pageSize });
  }

  async function changePage(page: number) {
    const nextFilters = { ...filters, page };
    setFilters(nextFilters);
    await loadEvents(nextFilters);
  }

  async function changePageSize(pageSize: number) {
    await applyFilters({ ...filters, pageSize });
  }

  async function setStatusFilter(status: ApplicationStatus | undefined) {
    await applyFilters({ ...filters, status });
  }

  async function showStatus(status: ApplicationStatus) {
    navigate("/dashboard/history");
    await applyFilters({ ...initialFilters, status, pageSize: filters.pageSize });
  }

  async function applySavedFilter(saved: SavedFilter) {
    await applyFilters({ ...initialFilters, ...saved.filters, pageSize: filters.pageSize });
  }

  async function saveFilter(name: string) {
    await api.createSavedFilter(name, filters);
    const result = await api.savedFilters();
    setSavedFilters(result.filters);
    setNotice(`Saved view “${name}”.`);
  }

  function replaceEvent(updated: ResumeEventDto) {
    setEvents((current) => current.map((row) => (row.id === updated.id ? updated : row)));
    setSelectedEvent((current) => (current?.id === updated.id ? updated : current));
  }

  function applyPromptToOwner(updated: AuthUser) {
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
      setUser(result.user);
      setProfiles((current) => current.map((profile) => (
        profile.id === result.user.id ? { ...profile, interviewPrompt: result.user.interviewPrompt } : profile
      )));
    } else {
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
    }
    applyPromptToOwner(result.user);
  }

  async function copyApplicationMaterial(event: ResumeEventDto, mode: CopyMode) {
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
      setError(errorMessage(err, "Could not copy."));
      throw err;
    }
  }

  async function openApplication(eventId: string, optimistic?: ResumeEventDto) {
    setError("");
    setSelectedEvent(optimistic || null);
    setLoadingDetailId(eventId);
    detailRequestRef.current = eventId;
    try {
      const { event } = await api.event(eventId);
      replaceEvent(event);
      if (detailRequestRef.current === eventId) setSelectedEvent(event);
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(errorMessage(err, "Failed to load application details."));
    } finally {
      if (detailRequestRef.current === eventId) {
        setLoadingDetailId((current) => (current === eventId ? null : current));
      }
    }
  }

  function closeApplication() {
    detailRequestRef.current = null;
    setSelectedEvent(null);
    setLoadingDetailId(null);
  }

  function refreshBoard() {
    setBoardRefreshToken((current) => current + 1);
  }

  async function refreshStats() {
    try {
      setStats(await api.stats(profileIds));
    } catch {
      // Best effort after inline updates.
    }
  }

  async function refreshAll() {
    refreshBoard();
    await Promise.all([loadEvents(filters), refreshStats()]);
  }

  async function changeProfileSelection(ids: string[]) {
    if (!ids.length) return;
    setSelectedProfileIds(ids);
    window.localStorage.setItem(PROFILE_SELECTION_KEY, JSON.stringify(ids.length === profiles.length ? "all" : ids));
    const selected = profileQuery(ids, profiles);
    const nextFilters = { ...filters, page: 1 };
    setFilters(nextFilters);
    closeApplication();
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
      refreshBoard();
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(errorMessage(err, "Failed to change profile selection."));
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
      setError(errorMessage(err, "Failed to update application."));
    }
  }

  async function createManualHistory(payload: ManualResumeEventInput) {
    setError("");
    const { event } = await api.createManualEvent(payload);
    setEvents((current) => [event, ...current.filter((row) => row.id !== event.id)]);
    setTotal((current) => current + 1);
    setManualEditor(null);
    navigate("/dashboard/history");
    setSelectedEvent(event);
    setNotice(`Added ${event.companyName || event.extractedCompanyName || "the application"}.`);
    refreshBoard();
    void refreshStats();
  }

  async function updateManualHistory(id: string, payload: ManualResumeEventInput) {
    setError("");
    const { event } = await api.updateEvent(id, payload);
    replaceEvent(event);
    setManualEditor(null);
    refreshBoard();
    void refreshStats();
  }

  async function confirmDelete() {
    const candidate = deleteCandidate;
    if (!candidate) return;
    setError("");
    try {
      await api.deleteEvent(candidate.id);
      setSelectedEvent((current) => current?.id === candidate.id ? null : current);
      const pageSize = filters.pageSize || 50;
      const nextTotal = Math.max(0, total - 1);
      const nextPage = Math.min(filters.page || 1, Math.max(1, Math.ceil(nextTotal / pageSize)));
      const nextFilters = { ...filters, page: nextPage };
      setFilters(nextFilters);
      await loadEvents(nextFilters);
      setManualEditor((current) => (current?.mode === "edit" && current.event.id === candidate.id ? null : current));
      setDeleteCandidate(null);
      setNotice("Application deleted.");
      refreshBoard();
      void refreshStats();
    } catch (err) {
      if (handleAuthError(err)) return;
      throw new Error(errorMessage(err, "Failed to delete the application."));
    }
  }

  async function createExtensionToken(name: string, profileId?: string) {
    const result = await api.createExtensionToken(name || "Chrome Extension", profileId || undefined);
    setNewExtensionToken(result.token);
    const tokenResult = await api.extensionTokens(profileIds);
    setTokens(tokenResult.tokens);
  }

  async function revokeExtensionToken(id: string) {
    await api.revokeExtensionToken(id);
    const result = await api.extensionTokens(profileIds);
    setTokens(result.tokens);
  }

  async function downloadResumeFile(event: ResumeEventDto) {
    setError("");
    if (!event.hasResumeFile) {
      setError("This resume was synced before file storage was enabled. Sync it again from the extension to store the PDF or DOCX file.");
      return;
    }
    setDownloadingEventId(event.id);
    try {
      const { blob, filename } = await api.downloadResumeFile(event.id);
      downloadBlob(blob, resumeDownloadFilename({
        headerFilename: filename,
        blobType: blob.type,
        storedFilename: event.resumeFilename,
        storedMimeType: event.resumeMimeType,
      }));
    } catch (err) {
      setError(errorMessage(err, "Could not download the resume file."));
    } finally {
      setDownloadingEventId(null);
    }
  }

  async function exportData(kind: ExportKind) {
    setError("");
    setExporting(kind);
    try {
      if (kind === "csv") {
        const csv = await historyCsv((page) => api.events({ ...filters, profileIds, page, pageSize: 100 }));
        downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `resume-history-${todayStamp()}.csv`);
      } else if (kind === "urls") {
        const { urls } = await api.eventUrls({ ...filters, profileIds });
        if (!urls.length) {
          setError("No job URLs match the current filters.");
          return;
        }
        downloadBlob(new Blob([`${urls.join("\n")}\n`], { type: "text/plain;charset=utf-8" }), `paul-job-urls-${todayStamp()}.txt`);
      } else {
        const { companies } = await api.appliedCompanies({ ...filters, profileIds });
        if (!companies.length) {
          setError("No applied companies match the current filters.");
          return;
        }
        downloadBlob(new Blob([`${companies.join("\n")}\n`], { type: "text/plain;charset=utf-8" }), `paul-applied-companies-${todayStamp()}.txt`);
      }
    } catch (err) {
      if (handleAuthError(err)) return;
      setError(errorMessage(err, "Export failed."));
    } finally {
      setExporting(null);
    }
  }

  async function signOut() {
    await logout().catch(() => clearAccessToken());
    navigate("/login");
  }

  return {
    loading,
    user,
    profiles,
    selectedProfileIds,
    profileIds,
    managedProfiles,
    isAdmin,
    canEdit,
    stats,
    events,
    total,
    totalPages,
    listLoading,
    filters,
    setFilters,
    savedFilters,
    tokens,
    newExtensionToken,
    error,
    setError,
    notice,
    setNotice,
    exporting,
    downloadingEventId,
    selectedEvent,
    loadingDetailId,
    manualEditor,
    eventEditor,
    deleteCandidate,
    boardRefreshToken,
    applyFilters,
    resetFilters,
    searchHistory,
    changePage,
    changePageSize,
    setStatusFilter,
    showStatus,
    applySavedFilter,
    saveFilter,
    changeProfileSelection,
    openApplication,
    closeApplication,
    updateApplication,
    createManualHistory,
    updateManualHistory,
    openManualCreate: () => setManualEditor({ mode: "create" }),
    openManualEdit: (event: ResumeEventDto) => setManualEditor({ mode: "edit", event }),
    closeManualEditor: () => setManualEditor(null),
    requestDelete: (event: ResumeEventDto) => setDeleteCandidate(event),
    cancelDelete: () => setDeleteCandidate(null),
    confirmDelete,
    openEventEditor: (application: ResumeEventDto, applicationEvent?: ApplicationEventDto) => setEventEditor({ application, applicationEvent }),
    closeEventEditor: () => setEventEditor(null),
    refreshBoard,
    refreshAll,
    saveInterviewPrompt,
    copyApplicationMaterial,
    createExtensionToken,
    revokeExtensionToken,
    downloadResumeFile,
    exportData,
    signOut,
  };
}

export type Workspace = ReturnType<typeof useWorkspaceState>;

const WorkspaceContext = createContext<Workspace | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const workspace = useWorkspaceState();
  return <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  return value;
}
