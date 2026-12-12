import jwt from "jsonwebtoken";
import { env } from "../config.js";
import { prisma } from "../db.js";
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
  return origin || "http://localhost:5173";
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
    signal: init?.signal ?? AbortSignal.timeout(12_000),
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

function chunk<T>(items: T[], size: number) {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}

export async function syncGoogleRange(userId: string, start: Date, end: Date, sourceId?: string) {
  const auth = await requireAccess(userId);
  if (!sourceId) await refreshCalendarList(auth.connection.id, auth.accessToken);
  const calendars = await prisma.googleCalendarSource.findMany({
    where: {
      connectionId: auth.connection.id,
      selected: true,
      ...(sourceId ? { id: sourceId } : {}),
    },
    orderBy: [{ primaryCalendar: "desc" }, { summary: "asc" }],
  });
  const linkedRows = await prisma.applicationEvent.findMany({
    where: { userId, googleEventId: { not: null } },
    select: { id: true, googleEventId: true },
  });
  const linkedByGoogleId = new Map(linkedRows.flatMap((row) => row.googleEventId ? [[row.googleEventId, row.id] as const] : []));
  const queue = sourceId ? calendars : calendars.slice(0, 1);

  for (const calendar of queue) {
    let items: GoogleApiEvent[] = [];
    try {
      const collected: GoogleApiEvent[] = [];
      let pageToken = "";
      for (let page = 0; page < 3; page += 1) {
        const payload = await googleFetch<{ items?: GoogleApiEvent[]; nextPageToken?: string }>(
          auth.accessToken,
          `/calendar/v3/calendars/${encodeURIComponent(calendar.googleCalendarId)}/events?singleEvents=true&maxResults=250&timeMin=${encodeURIComponent(start.toISOString())}&timeMax=${encodeURIComponent(end.toISOString())}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
        );
        collected.push(...(payload.items || []));
        if (!payload.nextPageToken) break;
        pageToken = payload.nextPageToken;
      }
      items = collected;
    } catch (error) {
      console.error(`Skipping Google calendar ${calendar.summary}:`, error);
      continue;
    }
    const privateIds = [...new Set(items.flatMap((item) => {
      const id = item.extendedProperties?.private?.rorexApplicationEventId;
      return id && item.id && !linkedByGoogleId.has(item.id) ? [id] : [];
    }))];
    const privateOwned = privateIds.length
      ? new Set((await prisma.applicationEvent.findMany({
        where: { userId, id: { in: privateIds } },
        select: { id: true },
      })).map((row) => row.id))
      : new Set<string>();
    const seen = new Set<string>();
    const cancelledIds: string[] = [];
    const linkedUpdates: Array<{ id: string; googleEventId: string; data: {
      title: string;
      location: string | null;
      startAt: Date;
      endAt: Date | null;
      isAllDay: boolean;
      timeZone: string;
      googleCalendarId: string;
      googleEventId: string;
      googleHtmlLink: string | null;
    } }> = [];
    const rows: Array<{
      googleEventId: string;
      title: string;
      description: string;
      location: string | null;
      htmlLink: string | null;
      isAllDay: boolean;
      startAt: Date;
      endAt: Date | null;
      timeZone: string;
    }> = [];
    for (const item of items) {
      if (!item.id) continue;
      seen.add(item.id);
      if (item.status === "cancelled") {
        cancelledIds.push(item.id);
        continue;
      }
      const interval = googleEventInterval(item.start, item.end);
      if (!interval) continue;
      const privateId = item.extendedProperties?.private?.rorexApplicationEventId;
      const linkedId = linkedByGoogleId.get(item.id) || (privateId && privateOwned.has(privateId) ? privateId : undefined);
      if (linkedId) {
        linkedUpdates.push({
          id: linkedId,
          googleEventId: item.id,
          data: {
            title: item.summary || "Untitled",
            location: item.location || null,
            startAt: interval.startAt,
            endAt: interval.endAt,
            isAllDay: interval.isAllDay,
            timeZone: interval.timeZone,
            googleCalendarId: calendar.googleCalendarId,
            googleEventId: item.id,
            googleHtmlLink: item.htmlLink || null,
          },
        });
        continue;
      }
      rows.push({
        googleEventId: item.id,
        title: item.summary || "(No title)",
        description: item.description || "",
        location: item.location || null,
        htmlLink: item.htmlLink || null,
        ...interval,
      });
    }
    if (cancelledIds.length) {
      await prisma.googleCalendarEvent.deleteMany({
        where: { sourceId: calendar.id, googleEventId: { in: cancelledIds } },
      });
    }
    for (const group of chunk(linkedUpdates, 40)) {
      await prisma.$transaction(group.map((row) => prisma.applicationEvent.update({
        where: { id: row.id },
        data: row.data,
      })));
      await prisma.googleCalendarEvent.deleteMany({
        where: { sourceId: calendar.id, googleEventId: { in: group.map((row) => row.googleEventId) } },
      });
    }
    for (const group of chunk(rows, 40)) {
      await prisma.$transaction(group.map((row) => prisma.googleCalendarEvent.upsert({
        where: { sourceId_googleEventId: { sourceId: calendar.id, googleEventId: row.googleEventId } },
        create: { userId, sourceId: calendar.id, ...row },
        update: {
          title: row.title,
          description: row.description,
          location: row.location,
          htmlLink: row.htmlLink,
          isAllDay: row.isAllDay,
          startAt: row.startAt,
          endAt: row.endAt,
          timeZone: row.timeZone,
        },
      })));
    }
    await prisma.googleCalendarEvent.deleteMany({
      where: {
        sourceId: calendar.id,
        startAt: { gte: start, lt: end },
        ...(seen.size ? { googleEventId: { notIn: [...seen] } } : {}),
      },
    });
  }
  await pushMissingApplicationEvents(userId, auth.connection.id, auth.accessToken, start, end);
}

async function pushMissingApplicationEvents(userId: string, connectionId: string, accessToken: string, start: Date, end: Date) {
  const calendar = await writableCalendar(connectionId);
  if (!calendar) return;
  const events = await prisma.applicationEvent.findMany({
    where: {
      userId,
      googleEventId: null,
      startAt: { lt: end },
      OR: [
        { endAt: { gt: start } },
        { endAt: null, startAt: { gte: start } },
      ],
    },
    select: { id: true },
    take: 3,
  });
  for (const event of events) {
    await pushApplicationEventToGoogle(event.id).catch(() => undefined);
    void accessToken;
  }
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
