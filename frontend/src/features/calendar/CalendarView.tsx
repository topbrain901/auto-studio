import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { DateSelectArg, DatesSetArg, EventClickArg, EventInput } from "@fullcalendar/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useWorkspace } from "@/app/workspaceState";
import { api, type CalendarEventDto, type GoogleCalendarStatus } from "@/lib/api";
import { MessageBar, Spinner } from "@/ui/common";
import { ConfirmDialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { EventDialog } from "./EventDialog";

type Selection = { startAt: string; endAt: string | null; allDay: boolean };
type ViewName = "timeGridWeek" | "timeGridDay" | "dayGridMonth";

const PAUL_COLOR = "#0f6cbd";

function defaultSelection(): Selection {
  const start = new Date();
  start.setMinutes(Math.floor(start.getMinutes() / 30) * 30 + 30, 0, 0);
  return { startAt: start.toISOString(), endAt: new Date(start.getTime() + 60 * 60 * 1000).toISOString(), allDay: false };
}

function eventTitle(event: CalendarEventDto) {
  if (event.source === "google") return event.title;
  return [event.companyName, event.jobTitle].filter(Boolean).join(" — ") || event.title;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" width="16" height="16">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z" />
      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.163 6.656 3.58 9 3.58z" />
    </svg>
  );
}

export function CalendarView() {
  const workspace = useWorkspace();
  const profileIds = workspace.profileIds;
  const currentUserId = workspace.user?.id || "";
  const readOnly = !workspace.canEdit;
  const calendarRef = useRef<FullCalendar>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [events, setEvents] = useState<CalendarEventDto[]>([]);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [title, setTitle] = useState("");
  const [view, setView] = useState<ViewName>("timeGridWeek");
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventDto | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);
  const [showPaul, setShowPaul] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);
  const [syncGeneration, setSyncGeneration] = useState(0);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const load = useCallback(async () => {
    if (!range) return;
    setLoading(true);
    setError("");
    try {
      const result = await api.calendarEvents(range.start, range.end, profileIds);
      const serverGoogle = result.events.filter((event) => event.source === "google");
      const paulEvents = result.events.filter((event) => event.source !== "google");
      setEvents((current) => [
        ...paulEvents,
        ...(serverGoogle.length ? serverGoogle : current.filter((event) => event.source === "google")),
      ]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the calendar.");
    } finally {
      setLoading(false);
    }
  }, [profileIds, range]);

  useEffect(() => {
    const google = searchParams.get("google");
    if (!google) return;
    if (google === "connected") setNotice("Google Calendar is connected. This week's events are syncing.");
    else setError(searchParams.get("reason") || "Google Calendar could not connect.");
    const next = new URLSearchParams(searchParams);
    next.delete("google");
    next.delete("reason");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let active = true;
    api.googleCalendarStatus()
      .then((next) => { if (active) setStatus(next); })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Could not check Google Calendar."); });
    return () => { active = false; };
  }, [refreshToken]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const selectedCalendarKey = (status?.calendars || []).filter((calendar) => calendar.selected).map((calendar) => calendar.id).join(",");

  useEffect(() => {
    if (!range || !status?.connected) return;
    const ids = selectedCalendarKey ? selectedCalendarKey.split(",") : [];
    const controller = new AbortController();
    let active = true;
    setSyncing(true);
    setError("");
    void (async () => {
      for (const id of ids) {
        if (!active) return;
        try {
          const result = await api.syncGoogleCalendar(range.start, range.end, id, controller.signal);
          if (!active) return;
          const incoming = Array.isArray(result.events) ? result.events : [];
          setEvents((current) => [...current.filter((event) => event.calendarId !== id), ...incoming]);
        } catch (caught) {
          if (!active || (caught instanceof Error && caught.name === "AbortError")) return;
          setError(caught instanceof Error ? caught.message : "Google Calendar sync failed.");
        }
      }
    })().finally(() => { if (active) setSyncing(false); });
    return () => {
      active = false;
      controller.abort();
    };
  }, [range, selectedCalendarKey, status?.connected, syncGeneration]);

  function datesSet(info: DatesSetArg) {
    const next = { start: info.start.toISOString(), end: info.end.toISOString() };
    setRange((current) => current?.start === next.start && current.end === next.end ? current : next);
    setTitle(info.view.title);
    setView(info.view.type as ViewName);
  }

  function select(info: DateSelectArg) {
    if (readOnly) return;
    setSelection({ startAt: info.startStr, endAt: info.endStr || null, allDay: info.allDay });
  }

  function openEvent(info: EventClickArg) {
    if (readOnly) return;
    const event = info.event.extendedProps.calendarEvent as CalendarEventDto | undefined;
    if (event) setSelectedEvent(event);
  }

  function saved() {
    setRefreshToken((current) => current + 1);
    workspace.refreshBoard();
  }

  async function signInWithGoogle() {
    setError("");
    if (status && !status.configured) {
      setError("Google sign-in isn't set up on the server yet. Add the Google client ID and secret, then try again.");
      return;
    }
    const tab = window.open("", "_blank");
    try {
      const result = await api.googleConnectUrl();
      if (tab) tab.location.href = result.url;
      else window.location.assign(result.url);
    } catch (caught) {
      tab?.close();
      setError(caught instanceof Error ? caught.message : "Google sign-in could not open.");
    }
  }

  async function disconnectGoogle() {
    await api.disconnectGoogleCalendar();
    setStatus((current) => current ? { ...current, connected: false, email: null, calendars: [] } : current);
    setRefreshToken((current) => current + 1);
    setConfirmDisconnect(false);
    setNotice("Google Calendar is disconnected.");
  }

  async function toggleCalendar(id: string, selected: boolean) {
    setStatus((current) => current ? {
      ...current,
      calendars: current.calendars.map((calendar) => calendar.id === id ? { ...calendar, selected } : calendar),
    } : current);
    try {
      await api.setGoogleCalendarSelected(id, selected);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update that calendar.");
    }
    setRefreshToken((current) => current + 1);
  }

  const api$ = () => calendarRef.current?.getApi();
  const calendarEvents: EventInput[] = events
    .filter((event) => event.source === "google" || showPaul)
    .map((event) => ({
      id: `${event.source}:${event.id}`,
      title: eventTitle(event),
      start: event.isAllDay ? event.startAt.slice(0, 10) : event.startAt,
      end: event.isAllDay ? event.endAt?.slice(0, 10) : event.endAt || undefined,
      allDay: event.isAllDay,
      backgroundColor: event.color,
      borderColor: event.color,
      textColor: event.textColor,
      classNames: [event.source === "google" ? "fc-source-google" : "fc-source-paul"],
      extendedProps: { calendarEvent: event },
    }));

  return (
    <div className="calendar-view">
      <div className="command-bar" role="toolbar" aria-label="Calendar commands">
        {!readOnly ? (
          <button className="btn btn-primary" type="button" onClick={() => setSelection(defaultSelection())}>
            <Icon name="add" size={18} /> New event
          </button>
        ) : null}
        <button className="btn btn-subtle" type="button" onClick={() => api$()?.today()}>
          <Icon name="calendar" size={18} /> Today
        </button>
        <span className="nav-arrows">
          <button className="btn btn-subtle btn-icon" type="button" aria-label="Previous" onClick={() => api$()?.prev()}><Icon name="chevronLeft" size={18} /></button>
          <button className="btn btn-subtle btn-icon" type="button" aria-label="Next" onClick={() => api$()?.next()}><Icon name="chevronRight" size={18} /></button>
        </span>
        <h2 className="calendar-title">{title}</h2>
        {loading || syncing ? <Spinner size="small" label={syncing ? "Syncing" : undefined} /> : null}
        <span className="command-spacer" />
        <div className="segmented" role="group" aria-label="Calendar view">
          {([["timeGridDay", "Day"], ["timeGridWeek", "Week"], ["dayGridMonth", "Month"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => api$()?.changeView(value)}>{label}</button>
          ))}
        </div>
        {status?.connected ? (
          <button className="btn btn-subtle" type="button" disabled={syncing} onClick={() => setSyncGeneration((current) => current + 1)}>
            <Icon name="sync" size={18} /> {syncing ? "Syncing…" : "Sync"}
          </button>
        ) : null}
      </div>

      {notice ? <MessageBar tone="success" onDismiss={() => setNotice("")}>{notice}</MessageBar> : null}
      {error ? (
        <MessageBar tone="error" onDismiss={() => setError("")} action={<button className="btn btn-sm" type="button" onClick={() => setRefreshToken((current) => current + 1)}>Try again</button>}>
          {error}
        </MessageBar>
      ) : null}
      {readOnly ? <MessageBar tone="info">You're viewing events for several profiles. Choose a single profile to add or change events.</MessageBar> : null}

      <div className="calendar-layout">
        <aside className="calendar-side" aria-label="Calendars">
          <section className="side-section">
            <h3>My calendars</h3>
            <label className="calendar-source">
              <input type="checkbox" className="checkbox" checked={showPaul} onChange={(event) => setShowPaul(event.target.checked)} />
              <span className="calendar-swatch" style={{ background: PAUL_COLOR }} />
              <span>
                Interviews
                <small>Events linked to applications</small>
              </span>
            </label>
          </section>

          <section className="side-section">
            <h3>Google Calendar</h3>
            {status?.connected ? (
              <>
                <p className="google-account"><GoogleMark /> {status.email || "Connected account"}</p>
                {status.calendars.map((calendar) => (
                  <label className="calendar-source" key={calendar.id}>
                    <input type="checkbox" className="checkbox" checked={calendar.selected} onChange={(event) => void toggleCalendar(calendar.id, event.target.checked)} />
                    <span className="calendar-swatch" style={{ background: calendar.backgroundColor }} />
                    <span>
                      {calendar.summary}
                      <small>{calendar.primary ? "Primary" : calendar.accessRole.charAt(0).toUpperCase() + calendar.accessRole.slice(1)}</small>
                    </span>
                  </label>
                ))}
                <button className="btn btn-subtle btn-sm" type="button" onClick={() => setConfirmDisconnect(true)}>
                  <Icon name="signOut" size={16} /> Disconnect
                </button>
              </>
            ) : (
              <div className="connect-card">
                <p>Show your Google calendars next to your interviews and edit them here.</p>
                <button className="btn google-btn" type="button" onClick={() => void signInWithGoogle()}>
                  <GoogleMark /> Connect Google
                </button>
                <small>Sign-in opens in a new tab.</small>
              </div>
            )}
          </section>
        </aside>

        <section className={`calendar-surface${loading && !syncing ? " is-loading" : ""}`}>
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView="timeGridWeek"
            headerToolbar={false}
            events={calendarEvents}
            selectable={!readOnly}
            selectMirror
            nowIndicator
            stickyHeaderDates
            firstDay={1}
            allDaySlot
            allDayText="All day"
            slotMinTime="00:00:00"
            slotMaxTime="24:00:00"
            scrollTime="07:00:00"
            slotEventOverlap
            eventMinHeight={20}
            height="100%"
            expandRows
            dayMaxEvents={3}
            datesSet={datesSet}
            select={select}
            eventClick={openEvent}
            eventTimeFormat={{ hour: "numeric", minute: "2-digit", meridiem: "short" }}
            slotLabelFormat={{ hour: "numeric", meridiem: "short" }}
            dayHeaderFormat={view === "dayGridMonth" ? { weekday: "short" } : { weekday: "short", day: "numeric" }}
          />
        </section>
      </div>

      {selection ? (
        <EventDialog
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
        <EventDialog
          initialEvent={selectedEvent}
          profileIds={profileIds}
          googleConnected={Boolean(status?.connected)}
          currentUserId={currentUserId}
          onClose={() => setSelectedEvent(null)}
          onSaved={saved}
        />
      ) : null}
      {confirmDisconnect ? (
        <ConfirmDialog
          title="Disconnect Google Calendar?"
          message="Events already saved in Paul stay here. You can reconnect at any time."
          confirmLabel="Disconnect"
          busyLabel="Disconnecting…"
          onCancel={() => setConfirmDisconnect(false)}
          onConfirm={disconnectGoogle}
        />
      ) : null}
    </div>
  );
}
