import type {
  ApplicationEventDto,
  ApplicationStatus,
  AuthUser,
  CalendarEventDto,
  CalendarEventInput,
  DashboardStatsDto,
  InterviewOutcome,
  InterviewRoundType,
  ManualResumeEventInput,
  ProfileSummary,
  ResumeEventDto,
  ResumeEventQuery,
  UpdateApplicationInput,
} from "@rorex/shared";

export type ProgressBoardEvent = Partial<ResumeEventDto> & {
  id: string;
  companyName: string | null;
  jobTitle: string | null;
  status: ApplicationStatus;
  resumeFilename: string;
  owner: ProfileSummary;
};

export type ProgressStage = {
  id: string;
  name: string;
  status: ApplicationStatus | null;
  position: number;
  isSystem: boolean;
};

export type ProgressBoardItem = {
  id: string;
  eventId: string;
  stageId: string;
  position: number;
  event: ProgressBoardEvent;
  events: ApplicationEventDto[];
};

export type ProgressBoardResponse = {
  stages: ProgressStage[];
  items: ProgressBoardItem[];
  readOnly: boolean;
  boardMode: "profile" | "status";
  pagination: Record<string, {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  }>;
};

export type ProgressCandidate = {
  id: string;
  companyName: string | null;
  jobTitle: string | null;
  status: ApplicationStatus;
  resumeFilename: string;
  owner?: ProfileSummary;
};

export type ApplicationEventPayload = {
  title: string;
  roundType: InterviewRoundType;
  outcome?: InterviewOutcome;
  startAt: string;
  endAt?: string | null;
  isAllDay?: boolean;
  timeZone?: string;
  location?: string | null;
  notes?: string | null;
};

export type { CalendarEventDto, CalendarEventInput };
export type { ApplicationEventDto };

export type GoogleCalendarInfo = {
  id: string;
  summary: string;
  backgroundColor: string;
  foregroundColor: string;
  selected: boolean;
  primary: boolean;
  accessRole: string;
};

export type GoogleCalendarStatus = {
  configured: boolean;
  connected: boolean;
  email: string | null;
  clientId: string;
  redirectUri: string;
  calendars: GoogleCalendarInfo[];
};

export type GoogleCalendarEventInput = {
  title: string;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt?: string | null;
  isAllDay?: boolean;
  timeZone?: string;
  applicationId?: string | null;
};

const defaultApiUrl =
  typeof window === "undefined"
    ? "http://localhost:4001"
    : `${window.location.protocol}//${window.location.hostname}:4001`;

export const API_URL = (import.meta.env.VITE_API_URL || defaultApiUrl).replace(/\/+$/, "");
const ACCESS_TOKEN_KEY = "rorex_access_token";

export type ApiError = Error & {
  status?: number;
  requiresReconnect?: boolean;
  connectionCount?: number;
};

export function getAccessToken() {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(ACCESS_TOKEN_KEY) || "";
}

export function setAccessToken(token: string) {
  if (typeof window !== "undefined") window.localStorage.setItem(ACCESS_TOKEN_KEY, token);
}

export function clearAccessToken() {
  if (typeof window !== "undefined") window.localStorage.removeItem(ACCESS_TOKEN_KEY);
}

let refreshRequest: Promise<boolean> | null = null;

async function refreshAccessToken() {
  if (!refreshRequest) {
    refreshRequest = fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
    }).then(async (response) => {
      if (!response.ok) {
        clearAccessToken();
        return false;
      }
      const result = await response.json() as { accessToken: string };
      setAccessToken(result.accessToken);
      return true;
    }).catch(() => {
      clearAccessToken();
      return false;
    }).finally(() => {
      refreshRequest = null;
    });
  }
  return refreshRequest;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) headers.set("Content-Type", "application/json");
  const request = () => {
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    else headers.delete("Authorization");
    return fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      credentials: "include",
    });
  };

  let response = await request();
  const canRefresh = !["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"].includes(path);
  if (response.status === 401 && canRefresh && await refreshAccessToken()) {
    response = await request();
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || `Request failed with ${response.status}`) as ApiError;
    error.status = response.status;
    error.requiresReconnect = body.requiresReconnect;
    error.connectionCount = body.connectionCount;
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function safelyDecodeFilename(value: string) {
  let decoded = value;
  for (let pass = 0; pass < 4; pass += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  return decoded;
}

export function filenameFromContentDisposition(value: string | null) {
  if (!value) return "";
  const encoded = value.match(/filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i);
  if (encoded?.[1]) {
    return safelyDecodeFilename(encoded[1].trim().replace(/^"|"$/g, ""));
  }
  const quoted = value.match(/filename="([^"]+)"/i);
  if (quoted?.[1]) return safelyDecodeFilename(quoted[1]);
  const plain = value.match(/filename\s*=\s*([^;]+)/i);
  return plain?.[1] ? safelyDecodeFilename(plain[1].trim()) : "";
}

export function screenshotUrl(id: string, kind: "jd" | "resume") {
  const path = kind === "jd" ? `/resume-events/${id}/jd-screenshot` : `/resume-events/${id}/resume-screenshot`;
  return `${API_URL}${path}`;
}

export async function downloadResumeEventFile(id: string) {
  const token = getAccessToken();
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_URL}/resume-events/${id}/download`, {
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || `Request failed with ${response.status}`) as ApiError;
    error.status = response.status;
    throw error;
  }

  return {
    blob: await response.blob(),
    filename: filenameFromContentDisposition(response.headers.get("Content-Disposition")),
  };
}

export function resumeDownloadFilename(options: {
  headerFilename: string;
  blobType: string;
  storedFilename: string;
  storedMimeType: string | null;
}) {
  const type = (options.blobType || options.storedMimeType || "").split(";")[0]!.trim().toLowerCase();
  const extension = type === "application/pdf"
    ? "pdf"
    : type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      ? "docx"
      : "";
  const candidate = options.headerFilename.trim()
    || options.storedFilename.trim()
    || (extension === "pdf" ? "resume.pdf" : "resume.docx");
  if (!extension) return candidate;
  const base = candidate.replace(/\.(?:pdf|docx)$/i, "").trim() || "resume";
  return `${base}.${extension}`;
}

export async function login(email: string, password: string) {
  const result = await apiFetch<{ accessToken: string; user: AuthUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setAccessToken(result.accessToken);
  return result;
}

export async function register(email: string, password: string, displayName?: string) {
  const result = await apiFetch<{ accessToken: string; user: AuthUser }>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password, displayName }),
  });
  setAccessToken(result.accessToken);
  return result;
}

export async function logout() {
  await apiFetch<void>("/auth/logout", { method: "POST" });
  clearAccessToken();
}

export function queryString(filters: Partial<ResumeEventQuery>) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  });
  return params.toString();
}

export const api = {
  me: () => apiFetch<{ user: AuthUser }>("/auth/me"),
  updateInterviewPrompt: (interviewPrompt: string, profileId?: string) =>
    apiFetch<{ user: AuthUser }>("/auth/interview-prompt", {
      method: "PATCH",
      body: JSON.stringify({ interviewPrompt, ...(profileId ? { profileId } : {}) }),
    }),
  profiles: () => apiFetch<{ profiles: ProfileSummary[] }>("/profiles"),
  stats: (profileIds = "all") =>
    apiFetch<DashboardStatsDto>(`/dashboard/stats?${queryString({ profileIds })}`),
  events: (filters: Partial<ResumeEventQuery>) =>
    apiFetch<{ events: ResumeEventDto[]; total: number; totalPages: number; page: number; pageSize: number }>(
      `/resume-events?${queryString(filters)}`,
    ),
  eventUrls: (filters: Partial<ResumeEventQuery>) =>
    apiFetch<{ urls: string[]; total: number }>(`/resume-events/urls?${queryString(filters)}`),
  appliedCompanies: (filters: Partial<ResumeEventQuery>) =>
    apiFetch<{ companies: string[]; total: number }>(`/resume-events/applied-companies?${queryString(filters)}`),
  event: (id: string) => apiFetch<{ event: ResumeEventDto }>(`/resume-events/${id}`),
  createManualEvent: (body: ManualResumeEventInput) =>
    apiFetch<{ event: ResumeEventDto }>("/resume-events", { method: "POST", body: JSON.stringify(body) }),
  updateEvent: (id: string, body: UpdateApplicationInput) =>
    apiFetch<{ event: ResumeEventDto }>(`/resume-events/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteEvent: (id: string) => apiFetch<void>(`/resume-events/${id}`, { method: "DELETE" }),
  createApplicationEvent: (applicationId: string, body: ApplicationEventPayload) =>
    apiFetch<{ applicationEvent: ApplicationEventDto }>(`/resume-events/${applicationId}/events`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateApplicationEvent: (applicationId: string, applicationEventId: string, body: Partial<ApplicationEventPayload>) =>
    apiFetch<{ applicationEvent: ApplicationEventDto }>(`/resume-events/${applicationId}/events/${applicationEventId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteApplicationEvent: (applicationId: string, applicationEventId: string) =>
    apiFetch<void>(`/resume-events/${applicationId}/events/${applicationEventId}`, { method: "DELETE" }),
  progressBoard: (filters: { stageId?: string; q?: string; page?: number; pageSize?: number; profileIds?: string } = {}) =>
    apiFetch<ProgressBoardResponse>(`/progress-board?${queryString(filters)}`),
  progressCandidates: (q = "", includeAdded = false, profileIds = "") => {
    const params = new URLSearchParams({ q, includeAdded: String(includeAdded) });
    if (profileIds) params.set("profileIds", profileIds);
    return apiFetch<{ events: ProgressCandidate[] }>(`/progress-board/candidates?${params}`);
  },
  addProgressItem: (eventId: string) =>
    apiFetch<{ item: ProgressBoardItem }>("/progress-board/items", {
      method: "POST",
      body: JSON.stringify({ eventId }),
    }),
  moveProgressItem: (itemId: string, body: { stageId: string; position?: number }) =>
    apiFetch<{ item: ProgressBoardItem }>(`/progress-board/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteProgressItem: (itemId: string) =>
    apiFetch<void>(`/progress-board/items/${itemId}`, { method: "DELETE" }),
  createProgressStage: (body: { name: string; afterStageId?: string }) =>
    apiFetch<{ stage: ProgressStage }>("/progress-board/stages", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProgressStage: (stageId: string, body: { name?: string; position?: number }) =>
    apiFetch<{ stage: ProgressStage }>(`/progress-board/stages/${stageId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteProgressStage: (stageId: string) =>
    apiFetch<void>(`/progress-board/stages/${stageId}`, { method: "DELETE" }),
  calendarEvents: (start: string, end: string, profileIds = "all") =>
    apiFetch<{ events: CalendarEventDto[] }>(
      `/calendar/events?${new URLSearchParams({ start, end, profileIds })}`,
    ),
  createCalendarEvent: (body: CalendarEventInput) =>
    apiFetch<{ applicationEventId: string }>("/calendar/events", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  googleCalendarStatus: () => apiFetch<GoogleCalendarStatus>("/calendar/google/status"),
  googleSignIn: (code: string) =>
    apiFetch<GoogleCalendarStatus>("/calendar/google/signin", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  googleConnectUrl: () => apiFetch<{ url: string }>("/calendar/google/connect", { method: "POST" }),
  disconnectGoogleCalendar: () => apiFetch<void>("/calendar/google/connection", { method: "DELETE" }),
  setGoogleCalendarSelected: (id: string, selected: boolean) =>
    apiFetch<void>(`/calendar/google/calendars/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ selected }),
    }),
  syncGoogleCalendar: (start: string, end: string, calendarId?: string, signal?: AbortSignal) =>
    apiFetch<{ events?: CalendarEventDto[] }>("/calendar/google/sync", {
      method: "POST",
      body: JSON.stringify({ start, end, ...(calendarId ? { calendarId } : {}) }),
      signal,
    }),
  createGoogleEvent: (body: GoogleCalendarEventInput) =>
    apiFetch<{ id: string }>("/calendar/google/events", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateGoogleEvent: (id: string, body: GoogleCalendarEventInput) =>
    apiFetch<{ id: string }>(`/calendar/google/events/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteGoogleEvent: (id: string) =>
    apiFetch<void>(`/calendar/google/events/${id}`, { method: "DELETE" }),
  downloadResumeFile: downloadResumeEventFile,
  savedFilters: () => apiFetch<{ filters: Array<{ id: string; name: string; filters: Partial<ResumeEventQuery> }> }>("/saved-filters"),
  createSavedFilter: (name: string, filters: Partial<ResumeEventQuery>) =>
    apiFetch("/saved-filters", { method: "POST", body: JSON.stringify({ name, filters }) }),
  extensionTokens: (profileIds?: string) =>
    apiFetch<{
      tokens: Array<{
        id: string;
        name: string;
        tokenPrefix: string;
        createdAt: string;
        lastUsedAt: string | null;
        revokedAt: string | null;
        userId?: string;
        owner?: { id: string; email: string; displayName: string | null };
      }>;
    }>(`/extension-tokens${profileIds ? `?${queryString({ profileIds })}` : ""}`),
  createExtensionToken: (name: string, profileId?: string) =>
    apiFetch<{ token: string; record: { id: string; name: string; tokenPrefix: string; createdAt: string } }>("/extension-tokens", {
      method: "POST",
      body: JSON.stringify({ name, ...(profileId ? { profileId } : {}) }),
    }),
  revokeExtensionToken: (id: string) => apiFetch<void>(`/extension-tokens/${id}`, { method: "DELETE" }),
  adminOverview: () => apiFetch<AdminOverview>("/admin/overview"),
  adminUsers: (filters: { q?: string; role?: "user" | "admin" } = {}) =>
    apiFetch<{ users: AdminUserRecord[] }>(`/admin/users${adminQuery(filters)}`),
  createAdminUser: (body: { email: string; password: string; displayName?: string; role: "user" | "admin" }) =>
    apiFetch<{ user: AdminUserRecord }>("/admin/users", { method: "POST", body: JSON.stringify(body) }),
  updateAdminUser: (id: string, body: {
    email?: string;
    displayName?: string | null;
    role?: "user" | "admin";
    password?: string;
    interviewPrompt?: string;
  }) =>
    apiFetch<{ user: AdminUserRecord; accessToken?: string }>(`/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  setAdminUserPassword: (id: string, password: string) =>
    apiFetch<{ ok: true; sessionsRevoked: number }>(`/admin/users/${id}/password`, {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  revokeAdminUserSessions: (id: string) =>
    apiFetch<{ sessionsRevoked: number }>(`/admin/users/${id}/sessions/revoke`, { method: "POST" }),
  deleteAdminUser: (id: string) => apiFetch<void>(`/admin/users/${id}`, { method: "DELETE" }),
  adminTokens: (userId: string) =>
    apiFetch<{ tokens: AdminTokenRecord[] }>(`/admin/users/${userId}/tokens`),
  adminAllTokens: () => apiFetch<{ tokens: AdminTokenRecord[] }>("/admin/tokens"),
  createAdminToken: (userId: string, name: string) =>
    apiFetch<{ token: string; record: AdminTokenRecord }>(`/admin/users/${userId}/tokens`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  revokeAllAdminTokens: (userId: string) =>
    apiFetch<{ revoked: number }>(`/admin/users/${userId}/tokens/revoke-all`, { method: "POST" }),
  renameAdminToken: (userId: string, tokenId: string, name: string) =>
    apiFetch<{ token: AdminTokenRecord }>(`/admin/users/${userId}/tokens/${tokenId}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  revokeAdminToken: (userId: string, tokenId: string) =>
    apiFetch<{ token: AdminTokenRecord }>(`/admin/users/${userId}/tokens/${tokenId}`, { method: "DELETE" }),
  restoreAdminToken: (userId: string, tokenId: string) =>
    apiFetch<{ token: AdminTokenRecord }>(`/admin/users/${userId}/tokens/${tokenId}/restore`, { method: "POST" }),
};

export type AdminOverview = {
  users: number;
  admins: number;
  activeTokens: number;
  revokedTokens: number;
  activeSessions: number;
};

export type AdminUserRecord = {
  id: string;
  email: string;
  displayName: string | null;
  interviewPrompt: string;
  role: "user" | "admin";
  createdAt: string;
  updatedAt: string;
  isPlatformAdmin: boolean;
  activeTokenCount: number;
  revokedTokenCount: number;
  activeSessionCount: number;
  resumeEventCount: number;
  lastTokenUsedAt: string | null;
};

export type AdminTokenRecord = {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  secret: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  userEmail?: string;
  userName?: string | null;
};

function adminQuery(filters: { q?: string; role?: string }) {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.role) params.set("role", filters.role);
  const query = params.toString();
  return query ? `?${query}` : "";
}
