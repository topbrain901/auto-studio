import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import jwt from "jsonwebtoken";
import { env } from "../config.js";
import { databaseSchema, prisma } from "../db.js";
import { getJwtAccessSecret } from "../auth/secrets.js";
import { decryptSecret, encryptSecret } from "../utils/secretBox.js";
import { visibleOwnerWhere, type ProfileViewer } from "../utils/profileScope.js";

const GOOGLE_SCOPE = "openid email https://www.googleapis.com/auth/calendar";
const WRITABLE_ROLES = new Set(["owner", "writer"]);

type GoogleEventDate = {
  date?: string;
  dateTime?: string;
  timeZone?: string;
};

type GoogleApiEvent = {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: GoogleEventDate;
  end?: GoogleEventDate;
  extendedProperties?: { private?: Record<string, string> };
};

type GoogleCalendarListItem = {
  id: string;
  summary?: string;
  backgroundColor?: string;
  foregroundColor?: string;
  primary?: boolean;
  accessRole?: string;
};

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error_description?: string;
};

export type GoogleEventInput = {
  title: string;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt?: string | null;
  isAllDay?: boolean;
  timeZone?: string;
  applicationId?: string | null;
};

export function googleConfigured() {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function googleRedirectUri(host?: string, protocol?: string) {
  if (env.GOOGLE_REDIRECT_URI) return env.GOOGLE_REDIRECT_URI;
  if (host) return `${protocol || "https"}://${host}/auth/google/callback`;
  return `http://localhost:${env.API_PORT}/auth/google/callback`;
}

export function webAppUrl() {
  if (env.WEB_APP_URL) return env.WEB_APP_URL.replace(/\/+$/, "");
  const origin = env.CORS_ORIGINS.split(",").map((value) => value.trim()).find(Boolean);
  return origin || "http://localhost:3000";
}

export function googleEventInterval(start?: GoogleEventDate, end?: GoogleEventDate) {
  if (start?.date) {
    const startAt = new Date(`${start.date}T00:00:00.000Z`);
    const endAt = end?.date ? new Date(`${end.date}T00:00:00.000Z`) : null;
    if (Number.isNaN(startAt.getTime())) return null;
    return {
      isAllDay: true,
      startAt,
      endAt: endAt && !Number.isNaN(endAt.getTime()) ? endAt : null,
      timeZone: "UTC",
    };
  }
  if (!start?.dateTime) return null;
  const startAt = new Date(start.dateTime);
  const endAt = end?.dateTime ? new Date(end.dateTime) : null;
  if (Number.isNaN(startAt.getTime())) return null;
  return {
    isAllDay: false,
    startAt,
    endAt: endAt && !Number.isNaN(endAt.getTime()) ? endAt : null,
    timeZone: start.timeZone || "UTC",
  };
}

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function assertConfigured() {
  if (!googleConfigured()) {
    throw httpError(503, "Google sign-in is not set up on the server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then try again.");
  }
}

function canWrite(accessRole: string) {
  return WRITABLE_ROLES.has(accessRole);
}

async function encryptionSecret() {
  return getJwtAccessSecret();
}

async function googleTokenRequest(body: URLSearchParams) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(8_000),
  });
  const payload = await response.json() as TokenResponse;
  if (!response.ok || !payload.access_token) {
    throw httpError(502, payload.error_description || "Google did not return an access token.");
  }
  return payload;
}

async function googleFetch<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://www.googleapis.com${path}`, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(8_000),
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (response.status === 204) return null as T;
  const payload = await response.json().catch(() => ({})) as { error?: { message?: string } };
  if (!response.ok) {
    throw httpError(response.status === 401 || response.status === 403 ? 403 : 502, payload.error?.message || "Google Calendar request failed.");
  }
  return payload as T;
}

async function listPages<T>(accessToken: string, path: string, key: string) {
  const items: T[] = [];
  let pageToken = "";
  for (let page = 0; page < 20; page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const url = `${path}${pageToken ? `${separator}pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const payload = await googleFetch<{ nextPageToken?: string } & Record<string, T[] | undefined>>(accessToken, url);
    items.push(...(payload[key] || []));
    if (!payload.nextPageToken) break;
    pageToken = payload.nextPageToken;
  }
  return items;
}

async function accessTokenFor(userId: string) {
  const connection = await prisma.googleConnection.findUnique({ where: { userId } });
  if (!connection) return null;
  const secret = await encryptionSecret();
  if (connection.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
    return { connection, accessToken: decryptSecret(connection.accessTokenEncrypted, secret) };
  }
  if (!connection.refreshTokenEncrypted) {
    throw httpError(401, "Sign in with Google again to keep this calendar in sync.");
  }
  const refreshToken = decryptSecret(connection.refreshTokenEncrypted, secret);
  const payload = await googleTokenRequest(new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  }));
  const accessToken = payload.access_token!;
  await prisma.googleConnection.update({
    where: { id: connection.id },
    data: {
      accessTokenEncrypted: encryptSecret(accessToken, secret),
      accessTokenExpiresAt: new Date(Date.now() + (payload.expires_in || 3600) * 1000),
    },
  });
  return { connection, accessToken };
}

async function requireAccess(userId: string) {
  assertConfigured();
  const auth = await accessTokenFor(userId);
  if (!auth) throw httpError(404, "Connect Google Calendar first.");
  return auth;
}

export function safeCalendarReturn(value: unknown) {
  const fallback = `${webAppUrl()}/dashboard/calendar`;
  if (typeof value !== "string") return fallback;
  try {
    const url = new URL(value);
    const allowed = new Set(
      env.CORS_ORIGINS.split(",").map((item) => item.trim()).filter(Boolean),
    );
    if (env.WEB_APP_URL) allowed.add(new URL(env.WEB_APP_URL).origin);
    allowed.add(new URL(webAppUrl()).origin);
    if (url.pathname !== "/dashboard/calendar" || !allowed.has(url.origin)) return fallback;
    return `${url.origin}${url.pathname}`;
  } catch {
    return fallback;
  }
}

export async function googleConnectUrl(userId: string, returnTo?: string, redirectUri = googleRedirectUri()) {
  assertConfigured();
  const state = jwt.sign(
    {
      purpose: "google-oauth",
      sub: userId,
      redirectUri,
      returnTo: safeCalendarReturn(returnTo),
    },
    await encryptionSecret(),
    { expiresIn: "10m" },
  );
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

async function saveGoogleConnection(userId: string, token: TokenResponse) {
  if (!token.access_token) throw httpError(502, "Google did not return an access token.");
  const profile = await googleFetch<{ id?: string; email?: string }>(
    token.access_token,
    "/oauth2/v2/userinfo",
  );
  const secret = await encryptionSecret();
  const existing = await prisma.googleConnection.findUnique({ where: { userId } });
  const refreshToken = token.refresh_token
    || (existing?.refreshTokenEncrypted ? decryptSecret(existing.refreshTokenEncrypted, secret) : "");
  const data = {
    googleAccountId: profile.id || profile.email || userId,
    email: profile.email || "",
    accessTokenEncrypted: encryptSecret(token.access_token, secret),
    refreshTokenEncrypted: refreshToken ? encryptSecret(refreshToken, secret) : "",
    accessTokenExpiresAt: new Date(Date.now() + (token.expires_in || 3600) * 1000),
    scopes: token.scope || GOOGLE_SCOPE,
  };
  const connection = existing
    ? await prisma.googleConnection.update({ where: { id: existing.id }, data })
    : await prisma.googleConnection.create({ data: { userId, ...data } });
  await refreshCalendarList(connection.id, token.access_token);
}

export async function connectGoogleWithAuthCode(userId: string, code: string) {
  assertConfigured();
  const token = await googleTokenRequest(new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: "postmessage",
    grant_type: "authorization_code",
  }));
  await saveGoogleConnection(userId, token);
}

export async function finishGoogleOAuth(code: string, state: string) {
  assertConfigured();
  const payload = jwt.verify(state, await encryptionSecret()) as {
    purpose?: string;
    sub?: string;
    redirectUri?: string;
    returnTo?: string;
  };
  if (payload.purpose !== "google-oauth" || !payload.sub) {
    throw httpError(400, "Google sign-in expired. Try connecting again.");
  }
  const token = await googleTokenRequest(new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: payload.redirectUri || googleRedirectUri(),
    grant_type: "authorization_code",
  }));
  await saveGoogleConnection(payload.sub, token);
  return safeCalendarReturn(payload.returnTo);
}

async function refreshCalendarList(connectionId: string, accessToken: string) {
  const items = await listPages<GoogleCalendarListItem>(
    accessToken,
    "/calendar/v3/users/me/calendarList?maxResults=250",
    "items",
  );
  const existing = await prisma.googleCalendarSource.findMany({ where: { connectionId } });
  const byGoogleId = new Map(existing.map((row) => [row.googleCalendarId, row]));
  const seen = new Set<string>();
  for (const item of items) {
    if (!item.id) continue;
    seen.add(item.id);
    const data = {
      summary: item.summary || item.id,
      backgroundColor: item.backgroundColor || "#039be5",
      foregroundColor: item.foregroundColor || "#ffffff",
      primaryCalendar: Boolean(item.primary),
      accessRole: item.accessRole || "reader",
    };
    const current = byGoogleId.get(item.id);
    if (current) {
      await prisma.googleCalendarSource.update({ where: { id: current.id }, data });
    } else {
      await prisma.googleCalendarSource.create({
        data: { connectionId, googleCalendarId: item.id, selected: true, ...data },
      });
    }
  }
  const staleIds = existing.filter((row) => !seen.has(row.googleCalendarId)).map((row) => row.id);
  if (staleIds.length) {
    await prisma.googleCalendarSource.deleteMany({ where: { id: { in: staleIds } } });
  }
}

export async function googleCalendarStatus(userId: string) {
  const connection = googleConfigured()
    ? await prisma.googleConnection.findUnique({
      where: { userId },
      include: { calendars: { orderBy: [{ primaryCalendar: "desc" }, { summary: "asc" }] } },
    })
    : null;
  return {
    configured: googleConfigured(),
    connected: Boolean(connection),
    email: connection?.email || null,
    clientId: env.GOOGLE_CLIENT_ID,
    redirectUri: googleRedirectUri(),
    calendars: (connection?.calendars || []).map((calendar) => ({
      id: calendar.id,
      summary: calendar.summary,
      backgroundColor: calendar.backgroundColor,
      foregroundColor: calendar.foregroundColor,
      selected: calendar.selected,
      primary: calendar.primaryCalendar,
      accessRole: calendar.accessRole,
    })),
  };
}

export async function disconnectGoogle(userId: string) {
  await prisma.applicationEvent.updateMany({
    where: { userId, googleEventId: { not: null } },
    data: { googleCalendarId: null, googleEventId: null, googleHtmlLink: null },
  });
  await prisma.googleConnection.deleteMany({ where: { userId } });
}

export async function setGoogleCalendarSelected(userId: string, sourceId: string, selected: boolean) {
  const calendar = await prisma.googleCalendarSource.findFirst({
    where: { id: sourceId, connection: { userId } },
  });
  if (!calendar) throw httpError(404, "Google calendar not found.");
  await prisma.googleCalendarSource.update({
    where: { id: calendar.id },
    data: { selected },
  });
}

function googleEventBody(input: GoogleEventInput, description: string) {
  const timeZone = input.timeZone || "UTC";
  if (input.isAllDay) {
    const startDate = input.startAt.slice(0, 10);
    const endDate = input.endAt?.slice(0, 10);
    const exclusiveEnd = endDate && endDate > startDate ? endDate : addDays(startDate, 1);
    return {
      summary: input.title,
      description,
      location: input.location || undefined,
      start: { date: startDate },
      end: { date: exclusiveEnd },
    };
  }
  const endAt = input.endAt || new Date(new Date(input.startAt).getTime() + 60 * 60 * 1000).toISOString();
  return {
    summary: input.title,
    description,
    location: input.location || undefined,
    start: { dateTime: input.startAt, timeZone },
    end: { dateTime: endAt, timeZone },
  };
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function jobDescriptionText(input: {
  companyName?: string | null;
  jobTitle?: string | null;
  jobUrl?: string | null;
  jobDescription?: string | null;
  notes?: string | null;
}) {
  const parts = [
    input.companyName ? `Company: ${input.companyName}` : "",
    input.jobTitle ? `Role: ${input.jobTitle}` : "",
    input.jobUrl || "",
    input.notes || "",
    input.jobDescription || "",
  ].map((part) => part.trim()).filter(Boolean);
  return parts.join("\n\n").slice(0, 8000);
}

async function writableCalendar(connectionId: string, googleCalendarId?: string | null) {
  const calendars = await prisma.googleCalendarSource.findMany({ where: { connectionId } });
  if (googleCalendarId) {
    const current = calendars.find((calendar) => calendar.googleCalendarId === googleCalendarId);
    if (current && canWrite(current.accessRole)) return current;
  }
  return calendars.find((calendar) => calendar.primaryCalendar && canWrite(calendar.accessRole))
    || calendars.find((calendar) => calendar.selected && canWrite(calendar.accessRole))
    || calendars.find((calendar) => canWrite(calendar.accessRole))
    || null;
}

export async function pushApplicationEventToGoogle(applicationEventId: string) {
  if (!googleConfigured()) return;
  const event = await prisma.applicationEvent.findUnique({
    where: { id: applicationEventId },
    select: {
      id: true,
      userId: true,
      title: true,
      notes: true,
      location: true,
      startAt: true,
      endAt: true,
      isAllDay: true,
      timeZone: true,
      googleCalendarId: true,
      googleEventId: true,
      application: {
        select: {
          companyName: true,
          extractedCompanyName: true,
          jobTitle: true,
          extractedJobTitle: true,
          jobUrl: true,
          jobDescription: true,
        },
      },
    },
  });
  if (!event) return;
  const auth = await accessTokenFor(event.userId);
  if (!auth) return;
  const calendar = await writableCalendar(auth.connection.id, event.googleCalendarId);
  if (!calendar) return;
  const description = jobDescriptionText({
    companyName: event.application.companyName || event.application.extractedCompanyName,
    jobTitle: event.application.jobTitle || event.application.extractedJobTitle,
    jobUrl: event.application.jobUrl,
    jobDescription: event.application.jobDescription,
    notes: event.notes,
  });
  const body = {
    ...googleEventBody({
      title: event.title,
      location: event.location,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt?.toISOString() || null,
      isAllDay: event.isAllDay,
      timeZone: event.timeZone,
    }, description),
    extendedProperties: { private: { rorexApplicationEventId: event.id } },
  };
  const encodedCalendarId = encodeURIComponent(calendar.googleCalendarId);
  const saved = event.googleEventId
    ? await googleFetch<GoogleApiEvent>(
      auth.accessToken,
      `/calendar/v3/calendars/${encodedCalendarId}/events/${encodeURIComponent(event.googleEventId)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    )
    : await googleFetch<GoogleApiEvent>(
      auth.accessToken,
      `/calendar/v3/calendars/${encodedCalendarId}/events`,
      { method: "POST", body: JSON.stringify(body) },
    );
  if (!saved?.id) return;
  await prisma.applicationEvent.update({
    where: { id: event.id },
    data: {
      googleCalendarId: calendar.googleCalendarId,
      googleEventId: saved.id,
      googleHtmlLink: saved.htmlLink || null,
    },
  });
}

export async function removeApplicationEventFromGoogle(viewer: ProfileViewer, applicationEventId: string) {
  if (!googleConfigured()) return;
  const event = await prisma.applicationEvent.findFirst({
    where: { id: applicationEventId, ...visibleOwnerWhere(viewer) },
    select: { userId: true, googleCalendarId: true, googleEventId: true },
  });
  if (!event?.googleEventId || !event.googleCalendarId) return;
  const auth = await accessTokenFor(event.userId);
  if (!auth) return;
  await googleFetch(
    auth.accessToken,
    `/calendar/v3/calendars/${encodeURIComponent(event.googleCalendarId)}/events/${encodeURIComponent(event.googleEventId)}`,
    { method: "DELETE" },
  ).catch(() => undefined);
}

type SyncedCalendarEvent = {
  id: string;
  source: "google";
  title: string;
  roundType: "OTHER";
  outcome: "PENDING";
  startAt: string;
  endAt: string | null;
  isAllDay: boolean;
  timeZone: string;
  location: string | null;
  notes: string | null;
  applicationId: string | null;
  applicationLabel: string;
  companyName: string;
  jobTitle: string;
  jobDescription: string;
  jobUrl: string;
  color: string;
  textColor: string;
  calendarId: string;
  calendarName: string;
  htmlLink: string | null;
  writable: boolean;
  owner: {
    id: string;
    email: string;
    displayName: string | null;
    interviewPrompt: string;
    role: "user" | "admin";
  };
};

type StoredGoogleEvent = {
  id: string;
  googleEventId: string;
  title: string;
  description: string;
  location: string | null;
  htmlLink: string | null;
  isAllDay: boolean;
  startAt: Date;
  endAt: Date | null;
  timeZone: string;
  applicationId: string | null;
  application: {
    id: string;
    companyName: string;
    extractedCompanyName: string;
    jobTitle: string;
    extractedJobTitle: string;
    jobDescription: string;
    jobUrl: string;
  } | null;
};

const syncFlights = new Map<string, Promise<SyncedCalendarEvent[]>>();

function googleEventTable() {
  const schema = databaseSchema();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) throw new Error("Invalid database schema.");
  return Prisma.raw(`"${schema}"."GoogleCalendarEvent"`);
}

async function upsertGoogleEventRows(userId: string, sourceId: string, rows: StoredGoogleEvent[]) {
  if (!rows.length) return;
  const values = rows.map((row) => Prisma.sql`(
    ${row.id}, ${userId}, ${sourceId}, ${row.googleEventId}, ${row.title}, ${row.description},
    ${row.location}, ${row.startAt}, ${row.endAt}, ${row.isAllDay}, ${row.timeZone},
    ${row.htmlLink}, ${row.applicationId}, NOW(), NOW()
  )`);
  await prisma.$executeRaw`
    INSERT INTO ${googleEventTable()} (
      "id", "userId", "sourceId", "googleEventId", "title", "description", "location",
      "startAt", "endAt", "isAllDay", "timeZone", "htmlLink", "applicationId", "createdAt", "updatedAt"
    )
    VALUES ${Prisma.join(values)}
    ON CONFLICT ("sourceId", "googleEventId") DO UPDATE SET
      "title" = EXCLUDED."title",
      "description" = EXCLUDED."description",
      "location" = EXCLUDED."location",
      "startAt" = EXCLUDED."startAt",
      "endAt" = EXCLUDED."endAt",
      "isAllDay" = EXCLUDED."isAllDay",
      "timeZone" = EXCLUDED."timeZone",
      "htmlLink" = EXCLUDED."htmlLink",
      "applicationId" = COALESCE(EXCLUDED."applicationId", "GoogleCalendarEvent"."applicationId"),
      "updatedAt" = NOW()
  `;
}

function syncedEvent(
  row: StoredGoogleEvent,
  calendar: { id: string; summary: string; backgroundColor: string; foregroundColor: string; accessRole: string },
  owner: SyncedCalendarEvent["owner"],
): SyncedCalendarEvent {
  const companyName = row.application?.companyName || row.application?.extractedCompanyName || "";
  const jobTitle = row.application?.jobTitle || row.application?.extractedJobTitle || "";
  return {
    id: row.id,
    source: "google",
    title: row.title,
    roundType: "OTHER",
    outcome: "PENDING",
    startAt: row.startAt.toISOString(),
    endAt: row.endAt?.toISOString() ?? null,
    isAllDay: row.isAllDay,
    timeZone: row.timeZone,
    location: row.location,
    notes: row.description || null,
    applicationId: row.application?.id ?? row.applicationId,
    applicationLabel: [companyName, jobTitle].filter(Boolean).join(" — "),
    companyName,
    jobTitle,
    jobDescription: (row.application?.jobDescription || "").slice(0, 8000),
    jobUrl: row.application?.jobUrl || "",
    color: calendar.backgroundColor,
    textColor: calendar.foregroundColor,
    calendarId: calendar.id,
    calendarName: calendar.summary,
    htmlLink: row.htmlLink,
    writable: canWrite(calendar.accessRole),
    owner,
  };
}

async function syncOneCalendar(userId: string, start: Date, end: Date, sourceId?: string) {
  const auth = await requireAccess(userId);
  const calendar = await prisma.googleCalendarSource.findFirst({
    where: {
      connectionId: auth.connection.id,
      selected: true,
      ...(sourceId ? { id: sourceId } : {}),
    },
    orderBy: [{ primaryCalendar: "desc" }, { summary: "asc" }],
  });
  if (!calendar) return [];
  const owner = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, displayName: true, interviewPrompt: true, role: true },
  });
  if (!owner) return [];
  const eventQuery = `singleEvents=true&maxResults=250&timeMin=${encodeURIComponent(start.toISOString())}&timeMax=${encodeURIComponent(end.toISOString())}`;
  const eventPath = `/calendar/v3/calendars/${encodeURIComponent(calendar.googleCalendarId)}/events?${eventQuery}`;
  let payload: { items?: GoogleApiEvent[] };
  try {
    payload = await googleFetch<{ items?: GoogleApiEvent[] }>(auth.accessToken, `${eventPath}&orderBy=startTime`);
  } catch (orderedError) {
    try {
      payload = await googleFetch<{ items?: GoogleApiEvent[] }>(auth.accessToken, eventPath);
    } catch {
      throw orderedError;
    }
  }
  const linkedRows = await prisma.applicationEvent.findMany({
    where: { userId, googleEventId: { not: null } },
    select: { googleEventId: true },
  });
  const linkedIds = new Set(linkedRows.flatMap((row) => row.googleEventId ? [row.googleEventId] : []));
  const cancelledIds: string[] = [];
  const rows: StoredGoogleEvent[] = [];
  for (const item of payload.items || []) {
    if (!item.id) continue;
    if (item.status === "cancelled") {
      cancelledIds.push(item.id);
      continue;
    }
    if (linkedIds.has(item.id)) continue;
    const interval = googleEventInterval(item.start, item.end);
    if (!interval) continue;
    rows.push({
      id: randomUUID(),
      googleEventId: item.id,
      title: item.summary || "(No title)",
      description: (item.description || "").slice(0, 8000),
      location: item.location || null,
      htmlLink: item.htmlLink || null,
      applicationId: null,
      application: null,
      ...interval,
    });
  }
  const visible = rows.map((row) => syncedEvent(row, calendar, owner));
  void persistGoogleEvents(userId, calendar.id, rows, cancelledIds);
  return visible;
}

function persistGoogleEvents(userId: string, sourceId: string, rows: StoredGoogleEvent[], cancelledIds: string[]) {
  return (async () => {
    if (cancelledIds.length) {
      await prisma.googleCalendarEvent.deleteMany({
        where: { sourceId, googleEventId: { in: cancelledIds } },
      });
    }
    if (!rows.length) return;
    await prisma.googleCalendarEvent.createMany({
      data: rows.map((row) => ({
        id: row.id,
        userId,
        sourceId,
        googleEventId: row.googleEventId,
        title: row.title,
        description: row.description,
        location: row.location,
        htmlLink: row.htmlLink,
        isAllDay: row.isAllDay,
        startAt: row.startAt,
        endAt: row.endAt,
        timeZone: row.timeZone,
        applicationId: row.applicationId,
      })),
      skipDuplicates: true,
    });
    await upsertGoogleEventRows(userId, sourceId, rows);
  })().catch((error) => {
    console.error("Saving Google Calendar events failed:", error);
  });
}

export async function syncGoogleRange(userId: string, start: Date, end: Date, sourceId?: string) {
  const key = `${userId}:${sourceId || ""}:${start.toISOString()}:${end.toISOString()}`;
  const current = syncFlights.get(key);
  if (current) return current;
  const flight = syncOneCalendar(userId, start, end, sourceId).finally(() => {
    if (syncFlights.get(key) === flight) syncFlights.delete(key);
  });
  syncFlights.set(key, flight);
  return flight;
}

async function ownedApplicationId(viewer: ProfileViewer, applicationId?: string | null) {
  if (!applicationId) return null;
  const application = await prisma.tailoredResumeEvent.findFirst({
    where: { id: applicationId, ...visibleOwnerWhere(viewer) },
    select: { id: true },
  });
  if (!application) throw httpError(404, "Resume history was not found.");
  return application.id;
}

export async function createGoogleEvent(viewer: ProfileViewer, input: GoogleEventInput) {
  const auth = await requireAccess(viewer.id);
  const calendar = await writableCalendar(auth.connection.id);
  if (!calendar) throw httpError(403, "The connected Google account cannot add events.");
  const applicationId = await ownedApplicationId(viewer, input.applicationId);
  const saved = await googleFetch<GoogleApiEvent>(
    auth.accessToken,
    `/calendar/v3/calendars/${encodeURIComponent(calendar.googleCalendarId)}/events`,
    { method: "POST", body: JSON.stringify(googleEventBody(input, input.description || "")) },
  );
  if (!saved?.id) throw httpError(502, "Google Calendar did not save the event.");
  const interval = googleEventInterval(saved.start, saved.end) || {
    isAllDay: Boolean(input.isAllDay),
    startAt: new Date(input.startAt),
    endAt: input.endAt ? new Date(input.endAt) : null,
    timeZone: input.timeZone || "UTC",
  };
  return prisma.googleCalendarEvent.create({
    data: {
      userId: viewer.id,
      sourceId: calendar.id,
      googleEventId: saved.id,
      title: saved.summary || input.title,
      description: saved.description || input.description || "",
      location: saved.location || input.location || null,
      htmlLink: saved.htmlLink || null,
      applicationId,
      ...interval,
    },
  });
}

export async function updateGoogleEvent(viewer: ProfileViewer, eventId: string, input: GoogleEventInput) {
  const event = await prisma.googleCalendarEvent.findFirst({
    where: { id: eventId, userId: viewer.id },
    include: { source: true },
  });
  if (!event) throw httpError(404, "Calendar event not found.");
  const applicationId = input.applicationId === undefined
    ? event.applicationId
    : await ownedApplicationId(viewer, input.applicationId);
  if (canWrite(event.source.accessRole)) {
    const auth = await requireAccess(viewer.id);
    const saved = await googleFetch<GoogleApiEvent>(
      auth.accessToken,
      `/calendar/v3/calendars/${encodeURIComponent(event.source.googleCalendarId)}/events/${encodeURIComponent(event.googleEventId)}`,
      { method: "PATCH", body: JSON.stringify(googleEventBody(input, input.description ?? event.description)) },
    );
    const interval = saved ? googleEventInterval(saved.start, saved.end) : null;
    return prisma.googleCalendarEvent.update({
      where: { id: event.id },
      data: {
        title: saved?.summary || input.title,
        description: saved?.description ?? input.description ?? event.description,
        location: saved?.location ?? input.location ?? null,
        htmlLink: saved?.htmlLink || event.htmlLink,
        applicationId,
        ...(interval || {}),
      },
    });
  }
  return prisma.googleCalendarEvent.update({
    where: { id: event.id },
    data: { applicationId },
  });
}

export async function deleteGoogleEvent(viewer: ProfileViewer, eventId: string) {
  const event = await prisma.googleCalendarEvent.findFirst({
    where: { id: eventId, userId: viewer.id },
    include: { source: true },
  });
  if (!event) throw httpError(404, "Calendar event not found.");
  if (canWrite(event.source.accessRole)) {
    const auth = await requireAccess(viewer.id);
    await googleFetch(
      auth.accessToken,
      `/calendar/v3/calendars/${encodeURIComponent(event.source.googleCalendarId)}/events/${encodeURIComponent(event.googleEventId)}`,
      { method: "DELETE" },
    ).catch(() => undefined);
  }
  await prisma.googleCalendarEvent.delete({ where: { id: event.id } });
}
