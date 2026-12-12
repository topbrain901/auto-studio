import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth/middleware.js";
import {
  connectGoogleWithAuthCode,
  createGoogleEvent,
  deleteGoogleEvent,
  disconnectGoogle,
  finishGoogleOAuth,
  googleCalendarStatus,
  googleConnectUrl,
  googleRedirectUri,
  setGoogleCalendarSelected,
  syncGoogleRange,
  updateGoogleEvent,
  webAppUrl,
} from "../services/googleCalendar.js";

const eventInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20_000).nullable().optional(),
  location: z.string().trim().max(500).nullable().optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime().nullable().optional(),
  isAllDay: z.boolean().optional(),
  timeZone: z.string().trim().min(1).max(120).optional(),
  applicationId: z.string().trim().min(1).nullable().optional(),
});

const rangeSchema = z.object({
  start: z.string().datetime(),
  end: z.string().datetime(),
  calendarId: z.string().trim().min(1).optional(),
});

export const googleCalendarRouter = Router();

googleCalendarRouter.get("/auth/google/callback", async (req, res) => {
  const fallback = `${webAppUrl()}/dashboard/calendar`;
  try {
    const code = String(req.query.code || "");
    const state = String(req.query.state || "");
    if (!code || !state) throw new Error("Missing Google authorization code.");
    const destination = new URL(await finishGoogleOAuth(code, state));
    destination.searchParams.set("google", "connected");
    res.redirect(destination.toString());
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Google Calendar could not connect.";
    const destination = new URL(fallback);
    destination.searchParams.set("google", "error");
    destination.searchParams.set("reason", reason.slice(0, 180));
    res.redirect(destination.toString());
  }
});

googleCalendarRouter.get("/calendar/google/status", requireAuth, async (req, res, next) => {
  try {
    res.json(await googleCalendarStatus(req.user!.id));
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.post("/calendar/google/signin", requireAuth, async (req, res, next) => {
  try {
    const code = z.object({ code: z.string().trim().min(1) }).parse(req.body).code;
    await connectGoogleWithAuthCode(req.user!.id, code);
    res.json(await googleCalendarStatus(req.user!.id));
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.post("/calendar/google/connect", requireAuth, async (req, res, next) => {
  try {
    const origin = req.get("origin");
    const protocol = req.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol;
    const redirectUri = googleRedirectUri(req.get("host") || undefined, protocol);
    res.json({ url: await googleConnectUrl(req.user!.id, origin ? `${origin}/dashboard/calendar` : undefined, redirectUri) });
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.delete("/calendar/google/connection", requireAuth, async (req, res, next) => {
  try {
    await disconnectGoogle(req.user!.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.patch("/calendar/google/calendars/:id", requireAuth, async (req, res, next) => {
  try {
    const selected = z.object({ selected: z.boolean() }).parse(req.body).selected;
    await setGoogleCalendarSelected(req.user!.id, String(req.params.id || ""), selected);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.post("/calendar/google/sync", requireAuth, async (req, res, next) => {
  try {
    const range = rangeSchema.parse(req.body);
    await syncGoogleRange(req.user!.id, new Date(range.start), new Date(range.end), range.calendarId);
    res.json(await googleCalendarStatus(req.user!.id));
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.post("/calendar/google/events", requireAuth, async (req, res, next) => {
  try {
    const input = eventInputSchema.parse(req.body);
    const event = await createGoogleEvent(req.user!, input);
    res.status(201).json({ id: event.id });
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.patch("/calendar/google/events/:id", requireAuth, async (req, res, next) => {
  try {
    const input = eventInputSchema.parse(req.body);
    const event = await updateGoogleEvent(req.user!, String(req.params.id || ""), input);
    res.json({ id: event.id });
  } catch (error) {
    next(error);
  }
});

googleCalendarRouter.delete("/calendar/google/events/:id", requireAuth, async (req, res, next) => {
  try {
    await deleteGoogleEvent(req.user!, String(req.params.id || ""));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
