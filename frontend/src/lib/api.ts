import type {
  AuthUser,
  DashboardStatsDto,
  InterviewOutcome,
  InterviewRoundType,
  ManualResumeEventInput,
  ResumeEventDto,
  ResumeEventQuery,
  UpdateApplicationInput,
} from "@rorex/shared";

export type InterviewRoundPayload = {
  roundType: InterviewRoundType;
  scheduledAt?: string | null;
  outcome?: InterviewOutcome;
  notes?: string | null;
};

const API_URL = import.meta.env.VITE_API_URL || "http://192.168.71.133:4001";
const ACCESS_TOKEN_KEY = "rorex_access_token";

export type ApiError = Error & { status?: number };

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

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const error = new Error(body.error || `Request failed with ${response.status}`) as ApiError;
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function filenameFromContentDisposition(value: string | null) {
  if (!value) return "";
  const encoded = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (encoded?.[1]) return decodeURIComponent(encoded[1]);
  const quoted = value.match(/filename="([^"]+)"/i);
  return quoted?.[1] || "";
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
    filename: filenameFromContentDisposition(response.headers.get("Content-Disposition")) || "resume.docx",
  };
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
  stats: () => apiFetch<DashboardStatsDto>("/dashboard/stats"),
  events: (filters: Partial<ResumeEventQuery>) =>
    apiFetch<{ events: ResumeEventDto[]; total: number; totalPages: number; page: number; pageSize: number }>(
      `/resume-events?${queryString(filters)}`,
    ),
  event: (id: string) => apiFetch<{ event: ResumeEventDto }>(`/resume-events/${id}`),
  createManualEvent: (body: ManualResumeEventInput) =>
    apiFetch<{ event: ResumeEventDto }>("/resume-events", { method: "POST", body: JSON.stringify(body) }),
  updateEvent: (id: string, body: UpdateApplicationInput) =>
    apiFetch<{ event: ResumeEventDto }>(`/resume-events/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteEvent: (id: string) => apiFetch<void>(`/resume-events/${id}`, { method: "DELETE" }),
  createInterviewRound: (eventId: string, body: InterviewRoundPayload) =>
    apiFetch<{ event: ResumeEventDto }>(`/resume-events/${eventId}/interviews`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateInterviewRound: (eventId: string, roundId: string, body: Partial<InterviewRoundPayload>) =>
    apiFetch<{ event: ResumeEventDto }>(`/resume-events/${eventId}/interviews/${roundId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteInterviewRound: (eventId: string, roundId: string) =>
    apiFetch<{ event: ResumeEventDto }>(`/resume-events/${eventId}/interviews/${roundId}`, { method: "DELETE" }),
  downloadResumeFile: downloadResumeEventFile,
  savedFilters: () => apiFetch<{ filters: Array<{ id: string; name: string; filters: Partial<ResumeEventQuery> }> }>("/saved-filters"),
  createSavedFilter: (name: string, filters: Partial<ResumeEventQuery>) =>
    apiFetch("/saved-filters", { method: "POST", body: JSON.stringify({ name, filters }) }),
  extensionTokens: () =>
    apiFetch<{
      tokens: Array<{ id: string; name: string; tokenPrefix: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }>;
    }>("/extension-tokens"),
  createExtensionToken: (name: string) =>
    apiFetch<{ token: string; record: { id: string; name: string; tokenPrefix: string; createdAt: string } }>("/extension-tokens", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  revokeExtensionToken: (id: string) => apiFetch<void>(`/extension-tokens/${id}`, { method: "DELETE" }),
};
