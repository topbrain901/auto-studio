import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { DateSelectArg, DatesSetArg, EventClickArg, EventInput } from "@fullcalendar/core";
import { useCallback, useEffect, useState } from "react";
import { CalendarEventModal } from "./CalendarEventModal";
import { api, type CalendarEventDto } from "@/lib/api";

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

export function ApplicationCalendar({
  onBoardChanged,
  profileIds,
  readOnly,
}: {
  onBoardChanged?: () => void;
  profileIds: string;
  readOnly: boolean;
}) {
  const [events, setEvents] = useState<CalendarEventDto[]>([]);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventDto | null>(null);
  const [selection, setSelection] = useState<CalendarSelection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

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
    void load();
  }, [load, refreshToken]);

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

  const calendarEvents: EventInput[] = events.map((event) => ({
    id: event.id,
    title: `${event.owner.displayName || event.owner.email} · ${event.title} · ${event.applicationLabel}`,
    start: event.startAt,
    end: event.endAt || undefined,
    allDay: event.isAllDay,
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
              : "Track interviews and application events you enter in Rorex."}
          </p>
        </div>
        <div className="calendar-head-actions">
          {!readOnly ? (
            <button className="button secondary" type="button" onClick={() => setSelection(defaultSelection())}>
              + Add event
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="progress-error" role="alert">
          <span>{error}</span>
          <button className="button ghost compact" type="button" onClick={() => void load()}>Try again</button>
        </div>
      ) : null}

      <section className={`panel calendar-shell${loading ? " loading" : ""}`}>
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          headerToolbar={{
            left: "prev,next today",
            center: "title",
            right: "dayGridMonth,timeGridWeek,timeGridDay",
          }}
          buttonText={{ month: "Month", week: "Week", day: "Day", today: "Today" }}
          events={calendarEvents}
          selectable={!readOnly}
          selectMirror
          nowIndicator
          stickyHeaderDates
          height="100%"
          expandRows
          dayMaxEvents={3}
          datesSet={datesSet}
          select={select}
          eventClick={openEvent}
          eventTimeFormat={{ hour: "numeric", minute: "2-digit", meridiem: "short" }}
        />
        {loading ? <div className="calendar-loading">Refreshing calendar…</div> : null}
      </section>

      {selection ? (
        <CalendarEventModal
          initialStart={selection.startAt}
          initialEnd={selection.endAt}
          initialAllDay={selection.allDay}
          initialRoundType="SCREENING"
          profileIds={profileIds}
          onClose={() => setSelection(null)}
          onSaved={saved}
        />
      ) : null}
      {selectedEvent ? (
        <CalendarEventModal
          initialEvent={selectedEvent}
          profileIds={profileIds}
          onClose={() => setSelectedEvent(null)}
          onSaved={saved}
        />
      ) : null}
    </div>
  );
}
