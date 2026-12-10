import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { DateSelectArg, DatesSetArg, EventClickArg, EventInput } from "@fullcalendar/core";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarEventModal } from "./CalendarEventModal";
import { api, type CalendarEventDto, type GoogleCalendarStatus } from "@/lib/api";

type CalendarSelection = {
  startAt: string;
  endAt: string | null;
  allDay: boolean;
};

function defaultSelection(): CalendarSelection {
  const start = new Date();
  start.setMinutes(Math.floor(start.getMinutes() / 30) * 30 + 30, 0, 0);
  return {
    startAt: start.toISOString(),
    endAt: new Date(start.getTime() + 60 * 60 * 1000).toISOString(),
    allDay: false,
  };
}

function eventTitle(event: CalendarEventDto) {
  if (event.source === "google") return event.title;
  return [event.companyName, event.jobTitle].filter(Boolean).join(" — ") || event.title;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initCodeClient: (config: {
            client_id: string;
            scope: string;
            ux_mode: "popup";
            select_account?: boolean;
            callback: (response: GoogleCodeResponse) => void;
            error_callback?: () => void;
          }) => { requestCode: () => void };
        };
      };
    };
  }
}

type GoogleCodeResponse = {
  code?: string;
  error?: string;
  error_description?: string;
};

function loadGoogleIdentity() {
  const google = window.google;
  if (google?.accounts?.oauth2) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-google-identity]");
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Google sign-in failed to load.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.dataset.googleIdentity = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google sign-in failed to load."));
    document.head.appendChild(script);
  });
}

function GoogleSignInButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="google-signin" type="button" onClick={onClick}>
      <svg viewBox="0 0 18 18" aria-hidden="true" width="18" height="18">
        <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
        <path fill="#FBBC05" d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z" />
        <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.163 6.656 3.58 9 3.58z" />
      </svg>
      Sign in with Google
    </button>
  );
}

export function ApplicationCalendar({
  onBoardChanged,
  profileIds,
  currentUserId,
  readOnly,
}: {
  onBoardChanged?: () => void;
  profileIds: string;
  currentUserId: string;
  readOnly: boolean;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [events, setEvents] = useState<CalendarEventDto[]>([]);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventDto | null>(null);
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);
  const [showRorex, setShowRorex] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [syncGeneration, setSyncGeneration] = useState(0);

  const load = useCallback(async () => {
    if (!range) return;
    setLoading(true);
    setError("");
    try {
      const result = await api.calendarEvents(range.start, range.end, profileIds);
      setEvents(result.events);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the calendar.");
    } finally {
      setLoading(false);
    }
  }, [profileIds, range]);

  useEffect(() => {
    const google = searchParams.get("google");
    if (!google) return;
    if (google === "connected") setNotice("Google Calendar is connected. Events in this week are syncing.");
    else setNotice(searchParams.get("reason") || "Google Calendar could not connect.");
    const next = new URLSearchParams(searchParams);
    next.delete("google");
    next.delete("reason");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!status?.clientId) return;
    void loadGoogleIdentity().catch(() => undefined);
  }, [status?.clientId]);

  useEffect(() => {
    let active = true;
    api.googleCalendarStatus()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "Could not check Google Calendar.");
      });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  useEffect(() => {
    if (!range || !status?.connected) return;
    let active = true;
    setSyncing(true);
    api.syncGoogleCalendar(range.start, range.end)
      .then((next) => {
        if (!active) return;
        setStatus(next);
        setRefreshToken((current) => current + 1);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "Google Calendar sync failed.");
      })
      .finally(() => {
        if (active) setSyncing(false);
      });
    return () => {
      active = false;
    };
  }, [range, status?.connected, syncGeneration]);

  function datesSet(info: DatesSetArg) {
    const next = { start: info.start.toISOString(), end: info.end.toISOString() };
    setRange((current) => current?.start === next.start && current.end === next.end ? current : next);
  }

  function select(info: DateSelectArg) {
    if (readOnly) return;
    setSelection({
      startAt: info.startStr,
      endAt: info.endStr || null,
      allDay: info.allDay,
    });
  }

  function openEvent(info: EventClickArg) {
    if (readOnly) return;
    const event = info.event.extendedProps.calendarEvent as CalendarEventDto | undefined;
    if (event) setSelectedEvent(event);
  }

  function saved() {
    setRefreshToken((current) => current + 1);
    onBoardChanged?.();
  }

  function signInWithGoogle() {
    setError("");
    const identity = window.google?.accounts?.oauth2;
    if (!status?.clientId || !identity) {
      setError(status?.clientId
        ? "Google sign-in is still loading. Try again."
        : `Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server, and allow ${window.location.origin} as a Google JavaScript origin.`);
      return;
    }
    identity.initCodeClient({
      client_id: status.clientId,
      scope: "openid email https://www.googleapis.com/auth/calendar",
      ux_mode: "popup",
      select_account: true,
      callback: (response: GoogleCodeResponse) => {
        if (!response.code) {
          setError(response.error_description || "Google sign-in was cancelled.");
          return;
        }
        void api.googleSignIn(response.code)
          .then((next) => {
            setStatus(next);
            setNotice(`Signed in as ${next.email || "your Google account"}. Calendars are syncing.`);
            setSyncGeneration((current) => current + 1);
          })
          .catch((caught) => {
            setError(caught instanceof Error ? caught.message : "Google sign-in could not connect the calendar.");
          });
      },
      error_callback: () => setError("Google sign-in was closed before calendar access was allowed."),
    }).requestCode();
  }

  async function disconnectGoogle() {
    if (!window.confirm("Disconnect Google Calendar? Events already saved in Rorex stay here.")) return;
    setError("");
    try {
      await api.disconnectGoogleCalendar();
      setStatus((current) => current ? { ...current, connected: false, email: null, calendars: [] } : current);
      setRefreshToken((current) => current + 1);
      setNotice("Google Calendar is disconnected.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not disconnect Google Calendar.");
    }
  }

  async function toggleCalendar(id: string, selected: boolean) {
    setStatus((current) => current ? {
      ...current,
      calendars: current.calendars.map((calendar) => calendar.id === id ? { ...calendar, selected } : calendar),
    } : current);
    try {
      await api.setGoogleCalendarSelected(id, selected);
      setRefreshToken((current) => current + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update that calendar.");
      setRefreshToken((current) => current + 1);
    }
  }

  const visibleEvents = events.filter((event) => event.source === "google" || showRorex);
  const calendarEvents: EventInput[] = visibleEvents.map((event) => ({
    id: `${event.source}:${event.id}`,
    title: eventTitle(event),
    start: event.isAllDay ? event.startAt.slice(0, 10) : event.startAt,
    end: event.isAllDay ? event.endAt?.slice(0, 10) : event.endAt || undefined,
    allDay: event.isAllDay,
    backgroundColor: event.color,
    borderColor: event.color,
    textColor: event.textColor,
    classNames: ["calendar-event-linked"],
    extendedProps: { calendarEvent: event },
  }));

  return (
    <div className="calendar-page">
      <div className="page-head calendar-head">
        <div>
          <h1>Calendar</h1>
          <p className="sub">
            {readOnly
              ? "Viewing events for the selected profiles. Select one profile to make changes."
              : status?.connected
                ? `Every selected calendar from ${status.email || "your Google account"} stays in sync with this week view.`
                : "Sign in with Google to show every calendar from that account, then edit events here."}
          </p>
        </div>
        <div className="calendar-head-actions">
          {status?.connected ? (
            <button className="button ghost" type="button" disabled={syncing} onClick={() => setSyncGeneration((current) => current + 1)}>
              {syncing ? "Syncing…" : "Sync"}
            </button>
          ) : (
            <GoogleSignInButton onClick={signInWithGoogle} />
          )}
          {!readOnly ? (
            <button className="button secondary" type="button" onClick={() => setSelection(defaultSelection())}>
              + Add event
            </button>
          ) : null}
        </div>
      </div>

      {notice ? <p className="calendar-notice" role="status">{notice}</p> : null}
      {error ? (
        <div className="progress-error" role="alert">
          <span>{error}</span>
          <button className="button ghost compact" type="button" onClick={() => void load()}>Try again</button>
        </div>
      ) : null}

      <div className="calendar-layout">
        <aside className="panel calendar-sources">
          <strong>Calendars</strong>
          <ul className="calendar-source-list">
            <li>
              <label className="calendar-source">
                <input type="checkbox" checked={showRorex} onChange={(event) => setShowRorex(event.target.checked)} />
                <span className="calendar-swatch" style={{ background: "#1a73e8" }} />
                <span className="calendar-source-copy">
                  Rorex interviews
                  <small>Application events</small>
                </span>
              </label>
            </li>
            {(status?.calendars || []).map((calendar) => (
              <li key={calendar.id}>
                <label className="calendar-source">
                  <input
                    type="checkbox"
                    checked={calendar.selected}
                    onChange={(event) => void toggleCalendar(calendar.id, event.target.checked)}
                  />
                  <span className="calendar-swatch" style={{ background: calendar.backgroundColor }} />
                  <span className="calendar-source-copy">
                    {calendar.summary}
                    <small>{calendar.primary ? "Primary" : calendar.accessRole}</small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {status && !status.clientId ? (
            <p className="calendar-source-note">
              Google sign-in needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server. Allow {window.location.origin} as a JavaScript origin.
            </p>
          ) : status && !status.connected ? (
            <p className="calendar-source-note">
              Use the Google account you already use for Gmail. One prompt grants calendar access.
            </p>
          ) : null}
          {status?.connected ? (
            <div className="calendar-source-actions">
              <button className="button ghost compact" type="button" onClick={() => void disconnectGoogle()}>Disconnect</button>
            </div>
          ) : null}
        </aside>

        <section className={`panel calendar-shell${loading || syncing ? " loading" : ""}`}>
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView="timeGridWeek"
            headerToolbar={{
              left: "prev,next today",
              center: "title",
              right: "timeGridWeek,timeGridDay,dayGridMonth",
            }}
            buttonText={{ month: "Month", week: "Week", day: "Day", today: "Today" }}
            events={calendarEvents}
            selectable={!readOnly}
            selectMirror
            nowIndicator
            stickyHeaderDates
            firstDay={1}
            allDaySlot
            slotMinTime="00:00:00"
            slotMaxTime="24:00:00"
            scrollTime="07:00:00"
            slotEventOverlap
            eventMinHeight={18}
            height="100%"
            expandRows
            dayMaxEvents={false}
            datesSet={datesSet}
            select={select}
            eventClick={openEvent}
            eventTimeFormat={{ hour: "numeric", minute: "2-digit", meridiem: "short" }}
          />
          {loading || syncing ? <div className="calendar-loading">{syncing ? "Syncing Google Calendar…" : "Refreshing calendar…"}</div> : null}
        </section>
      </div>

      {selection ? (
        <CalendarEventModal
          initialStart={selection.startAt}
          initialEnd={selection.endAt}
          initialAllDay={selection.allDay}
          initialRoundType="SCREENING"
          profileIds={profileIds}
          googleConnected={Boolean(status?.connected)}
          currentUserId={currentUserId}
          onClose={() => setSelection(null)}
          onSaved={saved}
        />
      ) : null}
      {selectedEvent ? (
        <CalendarEventModal
          initialEvent={selectedEvent}
          profileIds={profileIds}
          googleConnected={Boolean(status?.connected)}
          currentUserId={currentUserId}
          onClose={() => setSelectedEvent(null)}
          onSaved={saved}
        />
      ) : null}
    </div>
  );
}
