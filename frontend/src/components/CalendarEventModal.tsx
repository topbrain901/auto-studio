import {
  INTERVIEW_OUTCOMES,
  INTERVIEW_ROUND_TYPES,
  type InterviewOutcome,
  type InterviewRoundType,
} from "@rorex/shared";
import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { AccessibleModal } from "./AccessibleModal";
import {
  api,
  type ApplicationEventDto,
  type CalendarEventDto,
  type ProgressCandidate,
} from "@/lib/api";

const ROUND_LABELS: Record<InterviewRoundType, string> = {
  SCREENING: "Screening",
  HR: "HR call",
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

type EditableEvent = CalendarEventDto | ApplicationEventDto;

type LinkedJob = {
  companyName: string;
  jobTitle: string;
  jobDescription: string;
  jobUrl: string;
};

function candidateLabel(candidate: ProgressCandidate) {
  const role = `${candidate.companyName || "Unknown company"} — ${candidate.jobTitle || "Unknown role"}`;
  const owner = candidate.owner?.displayName || candidate.owner?.email;
  return owner ? `${role} · ${owner}` : role;
}

export function toCalendarInputValue(value: string | null, allDay = false) {
  if (!value) return "";
  if (allDay) return value.slice(0, 10);
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromCalendarInputValue(value: string, allDay: boolean) {
  if (!value) return null;
  const date = allDay ? new Date(`${value}T00:00:00.000Z`) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function initialTimes(startAt?: string, endAt?: string | null, allDay = false) {
  if (startAt) {
    return {
      start: toCalendarInputValue(startAt, allDay),
      end: toCalendarInputValue(endAt ?? null, allDay),
    };
  }
  const start = new Date();
  start.setMinutes(Math.ceil(start.getMinutes() / 30) * 30, 0, 0);
  return {
    start: toCalendarInputValue(start.toISOString(), allDay),
    end: toCalendarInputValue(new Date(start.getTime() + 60 * 60 * 1000).toISOString(), allDay),
  };
}

export function CalendarEventModal({
  initialEvent,
  initialStart,
  initialEnd,
  initialAllDay = false,
  initialApplicationId = "",
  fixedApplicationLabel,
  initialRoundType = "OTHER",
  targetStageId,
  profileIds = "",
  googleConnected = false,
  currentUserId = "",
  onClose,
  onSaved,
}: {
  initialEvent?: EditableEvent | null;
  initialStart?: string;
  initialEnd?: string | null;
  initialAllDay?: boolean;
  initialApplicationId?: string;
  fixedApplicationLabel?: string;
  initialRoundType?: InterviewRoundType;
  targetStageId?: string;
  profileIds?: string;
  googleConnected?: boolean;
  currentUserId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const calendarEvent = initialEvent && "source" in initialEvent ? initialEvent : null;
  const isGoogle = calendarEvent?.source === "google";
  const isEditing = Boolean(initialEvent);
  const ownsGoogleEvent = !isGoogle || calendarEvent?.owner.id === currentUserId;
  const canChangeDetails = !isGoogle || Boolean(calendarEvent?.writable);
  const initialIsAllDay = initialEvent?.isAllDay ?? initialAllDay;
  const times = useMemo(
    () => initialTimes(initialEvent?.startAt || initialStart, initialEvent?.endAt || initialEnd, initialIsAllDay),
    [initialEnd, initialEvent, initialIsAllDay, initialStart],
  );
  const [title, setTitle] = useState(initialEvent?.title || "");
  const [roundType, setRoundType] = useState<InterviewRoundType>(initialEvent?.roundType || initialRoundType);
  const [outcome, setOutcome] = useState<InterviewOutcome>(initialEvent?.outcome || "PENDING");
  const [allDay, setAllDay] = useState(initialIsAllDay);
  const [start, setStart] = useState(times.start);
  const [end, setEnd] = useState(times.end);
  const [location, setLocation] = useState(initialEvent?.location || "");
  const [notes, setNotes] = useState(initialEvent?.notes || "");
  const [applicationId, setApplicationId] = useState(initialEvent?.applicationId || initialApplicationId);
  const [search, setSearch] = useState(calendarEvent?.applicationLabel || "");
  const [linkedJob, setLinkedJob] = useState<LinkedJob | null>(calendarEvent ? {
    companyName: calendarEvent.companyName,
    jobTitle: calendarEvent.jobTitle,
    jobDescription: calendarEvent.jobDescription,
    jobUrl: calendarEvent.jobUrl,
  } : null);
  const [searchResults, setSearchResults] = useState<ProgressCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [applicationMenuOpen, setApplicationMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const applicationLocked = !isGoogle && Boolean(initialEvent || initialApplicationId);
  const applicationInputId = useId();
  const applicationResultsId = useId();

  useEffect(() => {
    if (!applicationId) {
      setLinkedJob(null);
      return;
    }
    let active = true;
    api.event(applicationId)
      .then((result) => {
        if (!active) return;
        setLinkedJob({
          companyName: result.event.companyName || result.event.extractedCompanyName,
          jobTitle: result.event.jobTitle || result.event.extractedJobTitle,
          jobDescription: result.event.jobDescription,
          jobUrl: result.event.jobUrl,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [applicationId]);

  useEffect(() => {
    if (applicationLocked) return;
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api.progressCandidates(search, true, profileIds)
        .then((result) => {
          if (active) setSearchResults(result.events);
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [applicationLocked, profileIds, search]);

  function selectApplication(candidate: ProgressCandidate) {
    setApplicationId(candidate.id);
    setSearch(candidateLabel(candidate));
    setApplicationMenuOpen(false);
    setError("");
  }

  function toggleAllDay(next: boolean) {
    const startIso = fromCalendarInputValue(start, allDay);
    const endIso = fromCalendarInputValue(end, allDay);
    setAllDay(next);
    setStart(toCalendarInputValue(startIso, next));
    setEnd(toCalendarInputValue(endIso, next));
  }

  async function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    const startAt = fromCalendarInputValue(start, allDay);
    let endAt = fromCalendarInputValue(end, allDay);
    if (!applicationId && !(isGoogle || googleConnected)) {
      setError("Select a job application.");
      return;
    }
    if (isGoogle && !ownsGoogleEvent) {
      setError("This Google event belongs to another profile.");
      return;
    }
    if (!startAt) {
      setError("Choose a valid start time.");
      return;
    }
    if (allDay && (!endAt || new Date(endAt) <= new Date(startAt))) {
      endAt = new Date(new Date(startAt).getTime() + 86_400_000).toISOString();
    }
    if (endAt && new Date(endAt) < new Date(startAt)) {
      setError("End time must not be before start time.");
      return;
    }

    const payload = {
      title: title.trim(),
      roundType,
      outcome,
      startAt,
      endAt,
      isAllDay: allDay,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      location: location.trim() || null,
      notes: notes.trim() || null,
    };
    setSaving(true);
    setError("");
    try {
      if (isGoogle && initialEvent) {
        await api.updateGoogleEvent(initialEvent.id, {
          title: payload.title,
          description: payload.notes,
          location: payload.location,
          startAt: payload.startAt,
          endAt: payload.endAt,
          isAllDay: payload.isAllDay,
          timeZone: payload.timeZone,
          applicationId: applicationId || null,
        });
      } else if (initialEvent?.applicationId) {
        await api.updateApplicationEvent(initialEvent.applicationId, initialEvent.id, payload);
      } else if (applicationId) {
        await api.createCalendarEvent({
          ...payload,
          applicationId,
          targetStageId,
        });
      } else {
        await api.createGoogleEvent({
          title: payload.title,
          description: payload.notes,
          location: payload.location,
          startAt: payload.startAt,
          endAt: payload.endAt,
          isAllDay: payload.isAllDay,
          timeZone: payload.timeZone,
        });
      }
      onSaved();
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the event.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!initialEvent || !window.confirm(`Delete "${initialEvent.title}"? The linked resume history will be kept.`)) return;
    setDeleting(true);
    setError("");
    try {
      if (isGoogle) await api.deleteGoogleEvent(initialEvent.id);
      else if (initialEvent.applicationId) await api.deleteApplicationEvent(initialEvent.applicationId, initialEvent.id);
      onSaved();
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete the event.");
    } finally {
      setDeleting(false);
    }
  }

  const linkedLabel = fixedApplicationLabel
    || ("applicationLabel" in (initialEvent || {}) ? (initialEvent as CalendarEventDto).applicationLabel : "");

  return (
    <AccessibleModal
      title={isEditing ? (isGoogle ? "Edit calendar event" : "Edit application event") : "New calendar event"}
      onClose={onClose}
      className="calendar-event-modal"
    >
      <form className="calendar-event-form" onSubmit={(event) => void submit(event)}>
        <label className="field calendar-event-title">
          Title
          <input
            className="input"
            autoFocus
            required
            maxLength={200}
            placeholder="Interview, follow-up, deadline…"
            value={title}
            readOnly={!canChangeDetails}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        {isGoogle && !ownsGoogleEvent ? (
          <p className="calendar-source-note">This event belongs to another profile. You can review it here, and the owner can change it in Google Calendar.</p>
        ) : null}
        {googleConnected || isGoogle ? (
          <p className="calendar-source-note">Edits on a calendar you can change are written back to Google.</p>
        ) : null}

        {applicationLocked ? (
          <p className="calendar-linked-application">Linked to {linkedLabel || "selected application"}</p>
        ) : (
          <div
            className="calendar-application-combobox"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setApplicationMenuOpen(false);
              }
            }}
          >
            <label className="field" htmlFor={applicationInputId}>
              {googleConnected || isGoogle ? "Resume history" : "Job application"}
            </label>
            <div className="application-search-control">
              <input
                id={applicationInputId}
                className="input"
                placeholder="Search company, role, or job description…"
                value={search}
                role="combobox"
                aria-autocomplete="list"
                aria-controls={applicationResultsId}
                aria-expanded={applicationMenuOpen}
                aria-invalid={!applicationId && !(googleConnected || isGoogle)}
                onFocus={() => setApplicationMenuOpen(true)}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setApplicationId("");
                  setApplicationMenuOpen(true);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setApplicationMenuOpen(false);
                  if (event.key === "Enter" && applicationMenuOpen && searchResults.length === 1) {
                    event.preventDefault();
                    selectApplication(searchResults[0]!);
                  }
                }}
              />
              {applicationId ? (
                <button
                  className="application-search-clear"
                  type="button"
                  aria-label="Clear selected application"
                  onClick={() => {
                    setApplicationId("");
                    setSearch("");
                    setApplicationMenuOpen(true);
                  }}
                >
                  ×
                </button>
              ) : null}
            </div>
            {applicationMenuOpen ? (
              <div className="application-search-menu" id={applicationResultsId} role="listbox">
                {searching ? <p className="application-search-state">Searching…</p> : null}
                {searchResults.map((candidate) => (
                  <button
                    className={`application-search-option${candidate.id === applicationId ? " selected" : ""}`}
                    key={candidate.id}
                    type="button"
                    role="option"
                    aria-selected={candidate.id === applicationId}
                    onClick={() => selectApplication(candidate)}
                  >
                    <strong>{candidate.companyName || "Unknown company"}</strong>
                    <span>{candidate.jobTitle || "Unknown role"}</span>
                    <small>{candidate.resumeFilename}</small>
                  </button>
                ))}
                {!searching && !searchResults.length ? (
                  <p className="application-search-state">No matching applications.</p>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        {linkedJob && (linkedJob.companyName || linkedJob.jobTitle || linkedJob.jobDescription) ? (
          <section className="calendar-job-summary">
            <strong>{linkedJob.companyName || "Company"}</strong>
            {linkedJob.jobTitle ? <span>{linkedJob.jobTitle}</span> : null}
            {linkedJob.jobUrl ? <a href={linkedJob.jobUrl} target="_blank" rel="noreferrer">Open job posting</a> : null}
            {linkedJob.jobDescription ? <pre>{linkedJob.jobDescription}</pre> : <p className="calendar-source-note">No job description was saved with this application.</p>}
          </section>
        ) : null}
        {calendarEvent?.htmlLink ? (
          <a href={calendarEvent.htmlLink} target="_blank" rel="noreferrer">Open in Google Calendar</a>
        ) : null}

        {isGoogle ? null : (
          <div className="calendar-time-grid">
            <label className="field">
              Event type
              <select className="select" value={roundType} onChange={(event) => setRoundType(event.target.value as InterviewRoundType)}>
                {INTERVIEW_ROUND_TYPES.map((value) => <option key={value} value={value}>{ROUND_LABELS[value]}</option>)}
              </select>
            </label>
            <label className="field">
              Outcome
              <select className="select" value={outcome} onChange={(event) => setOutcome(event.target.value as InterviewOutcome)}>
                {INTERVIEW_OUTCOMES.map((value) => <option key={value} value={value}>{OUTCOME_LABELS[value]}</option>)}
              </select>
            </label>
          </div>
        )}

        <label className="calendar-all-day">
          <input type="checkbox" checked={allDay} disabled={!canChangeDetails} onChange={(event) => toggleAllDay(event.target.checked)} />
          All day
        </label>
        <div className="calendar-time-grid">
          <label className="field">
            {allDay ? "Start date" : "Starts"}
            <input className="input" required type={allDay ? "date" : "datetime-local"} value={start} readOnly={!canChangeDetails} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label className="field">
            {allDay ? "End date" : "Ends"}
            <input className="input" type={allDay ? "date" : "datetime-local"} value={end} readOnly={!canChangeDetails} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
        <label className="field">
          Location
          <input className="input" maxLength={500} placeholder="Office, phone, or meeting link" value={location} readOnly={!canChangeDetails} onChange={(event) => setLocation(event.target.value)} />
        </label>
        <label className="field">
          Notes
          <textarea className="textarea" rows={5} maxLength={20_000} value={notes} readOnly={!canChangeDetails} onChange={(event) => setNotes(event.target.value)} />
        </label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="modal-actions calendar-event-actions">
          {isEditing && canChangeDetails ? (
            <button className="button danger" type="button" disabled={saving || deleting} onClick={() => void remove()}>
              {deleting ? "Deleting…" : "Delete"}
            </button>
          ) : null}
          <span className="spacer" />
          <button className="button ghost" type="button" onClick={onClose} disabled={saving || deleting}>Cancel</button>
          <button className="button" type="submit" disabled={saving || deleting || !title.trim() || !ownsGoogleEvent || (!applicationId && !(isGoogle || googleConnected))}>
            {saving ? "Saving…" : isEditing ? "Save changes" : "Create event"}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}
