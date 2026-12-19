import {
  INTERVIEW_OUTCOMES,
  INTERVIEW_ROUND_TYPES,
  type InterviewOutcome,
  type InterviewRoundType,
} from "@rorex/shared";
import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { api, type ApplicationEventDto, type CalendarEventDto, type ProgressCandidate } from "@/lib/api";
import { MessageBar } from "@/ui/common";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";

const ROUND_LABELS: Record<InterviewRoundType, string> = {
  SCREENING: "Screening",
  HR: "HR call",
  TECHNICAL: "Technical",
  FINAL: "Final round",
  OTHER: "Other",
};

const OUTCOME_LABELS: Record<InterviewOutcome, string> = {
  PENDING: "Pending",
  PASSED: "Passed",
  FAILED: "Did not pass",
  CANCELLED: "Cancelled",
};

type EditableEvent = CalendarEventDto | ApplicationEventDto;
type LinkedJob = { companyName: string; jobTitle: string; jobDescription: string; jobUrl: string };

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
  if (startAt) return { start: toCalendarInputValue(startAt, allDay), end: toCalendarInputValue(endAt ?? null, allDay) };
  const start = new Date();
  start.setMinutes(Math.ceil(start.getMinutes() / 30) * 30, 0, 0);
  return {
    start: toCalendarInputValue(start.toISOString(), allDay),
    end: toCalendarInputValue(new Date(start.getTime() + 60 * 60 * 1000).toISOString(), allDay),
  };
}

export function EventDialog({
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
  const formId = useId();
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
  const [showDescription, setShowDescription] = useState(false);
  const [searchResults, setSearchResults] = useState<ProgressCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const applicationLocked = !isGoogle && Boolean(initialEvent || initialApplicationId);
  const inputId = useId();
  const resultsId = useId();
  const requiresApplication = !(isGoogle || googleConnected);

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
        .then((result) => { if (active) setSearchResults(result.events); })
        .catch(() => { if (active) setSearchResults([]); })
        .finally(() => { if (active) setSearching(false); });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [applicationLocked, profileIds, search]);

  function selectApplication(candidate: ProgressCandidate) {
    setApplicationId(candidate.id);
    setSearch(candidateLabel(candidate));
    setMenuOpen(false);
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
    if (!applicationId && requiresApplication) return setError("Choose the job application this event belongs to.");
    if (isGoogle && !ownsGoogleEvent) return setError("This Google event belongs to another profile.");
    if (!startAt) return setError("Choose a valid start time.");
    if (allDay && (!endAt || new Date(endAt) <= new Date(startAt))) {
      endAt = new Date(new Date(startAt).getTime() + 86_400_000).toISOString();
    }
    if (endAt && new Date(endAt) < new Date(startAt)) return setError("The end can't be before the start.");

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
        await api.createCalendarEvent({ ...payload, applicationId, targetStageId });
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
    if (!initialEvent) return;
    setDeleting(true);
    setError("");
    try {
      if (isGoogle) await api.deleteGoogleEvent(initialEvent.id);
      else if (initialEvent.applicationId) await api.deleteApplicationEvent(initialEvent.applicationId, initialEvent.id);
      onSaved();
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete the event.");
      setDeleting(false);
      setConfirmingDelete(false);
    }
  }

  const linkedLabel = fixedApplicationLabel || (calendarEvent?.applicationLabel ?? "");
  const busy = saving || deleting;

  return (
    <Dialog
      title={isEditing ? (isGoogle ? "Edit calendar event" : "Edit event") : "New event"}
      size="medium"
      onClose={onClose}
      dismissible={!busy}
      footer={confirmingDelete ? (
        <>
          <span className="dialog-footer-note"><Icon name="warning" size={16} /> Delete “{initialEvent?.title}”? The application is kept.</span>
          <button className="btn" type="button" disabled={deleting} onClick={() => setConfirmingDelete(false)}>Keep</button>
          <button className="btn btn-danger" type="button" disabled={deleting} onClick={() => void remove()}>{deleting ? "Deleting…" : "Delete event"}</button>
        </>
      ) : (
        <>
          {isEditing && canChangeDetails ? (
            <button className="btn btn-subtle danger-text dialog-footer-start" type="button" disabled={busy} onClick={() => setConfirmingDelete(true)}>
              <Icon name="delete" size={18} /> Delete
            </button>
          ) : null}
          <button className="btn" type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            className="btn btn-primary"
            type="submit"
            form={formId}
            disabled={busy || !title.trim() || !ownsGoogleEvent || (!applicationId && requiresApplication)}
          >
            {saving ? "Saving…" : isEditing ? "Save" : "Create event"}
          </button>
        </>
      )}
    >
      <form id={formId} className="event-form" onSubmit={(event) => void submit(event)}>
        <input
          className="input input-title"
          aria-label="Event title"
          autoFocus
          required
          maxLength={200}
          placeholder="Add a title, e.g. Technical interview"
          value={title}
          readOnly={!canChangeDetails}
          onChange={(event) => setTitle(event.target.value)}
        />

        {isGoogle && !ownsGoogleEvent ? (
          <MessageBar tone="warning">This event belongs to another profile. Its owner can change it in Google Calendar.</MessageBar>
        ) : null}
        {googleConnected || isGoogle ? (
          <MessageBar tone="info">Changes to calendars you can edit are written back to Google Calendar.</MessageBar>
        ) : null}

        <div className="event-row">
          <Icon name="clock" size={18} />
          <div className="event-row-body">
            <div className="event-times">
              <label className="field">
                <span className="field-label">{allDay ? "Start date" : "Starts"}</span>
                <input className="input" required type={allDay ? "date" : "datetime-local"} value={start} readOnly={!canChangeDetails} onChange={(event) => setStart(event.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">{allDay ? "End date" : "Ends"}</span>
                <input className="input" type={allDay ? "date" : "datetime-local"} value={end} readOnly={!canChangeDetails} onChange={(event) => setEnd(event.target.value)} />
              </label>
            </div>
            <label className="switch">
              <input type="checkbox" checked={allDay} disabled={!canChangeDetails} onChange={(event) => toggleAllDay(event.target.checked)} />
              <span className="switch-track" aria-hidden="true" />
              All day
            </label>
          </div>
        </div>

        <div className="event-row">
          <Icon name="briefcase" size={18} />
          <div className="event-row-body">
            {applicationLocked ? (
              <div className="linked-app">
                <span className="field-label">Application</span>
                <strong>{linkedLabel || "Selected application"}</strong>
              </div>
            ) : (
              <div
                className="combobox"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenuOpen(false);
                }}
              >
                <label className="field-label" htmlFor={inputId}>
                  {requiresApplication ? "Application" : "Link to an application (optional)"}
                </label>
                <span className="input-with-action">
                  <input
                    id={inputId}
                    className="input"
                    placeholder="Search company, role or description"
                    value={search}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-controls={resultsId}
                    aria-expanded={menuOpen}
                    aria-invalid={!applicationId && requiresApplication}
                    onFocus={() => setMenuOpen(true)}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setApplicationId("");
                      setMenuOpen(true);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && menuOpen) {
                        event.stopPropagation();
                        setMenuOpen(false);
                      }
                      if (event.key === "Enter" && menuOpen && searchResults.length === 1) {
                        event.preventDefault();
                        selectApplication(searchResults[0]!);
                      }
                    }}
                  />
                  {applicationId ? (
                    <button
                      className="btn btn-subtle btn-icon btn-sm"
                      type="button"
                      aria-label="Clear selected application"
                      onClick={() => { setApplicationId(""); setSearch(""); setMenuOpen(true); }}
                    >
                      <Icon name="dismiss" size={14} />
                    </button>
                  ) : null}
                </span>
                {menuOpen ? (
                  <div className="combobox-menu" id={resultsId} role="listbox">
                    {searching ? <p className="combobox-state">Searching…</p> : null}
                    {searchResults.map((candidate) => (
                      <button
                        className={`combobox-option${candidate.id === applicationId ? " selected" : ""}`}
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
                    {!searching && !searchResults.length ? <p className="combobox-state">No matching applications.</p> : null}
                  </div>
                ) : null}
              </div>
            )}
            {linkedJob && (linkedJob.companyName || linkedJob.jobTitle || linkedJob.jobDescription) ? (
              <div className="linked-job">
                <div className="linked-job-head">
                  <span>
                    <strong>{linkedJob.companyName || "Company"}</strong>
                    {linkedJob.jobTitle ? <span className="muted-text"> · {linkedJob.jobTitle}</span> : null}
                  </span>
                  {linkedJob.jobUrl ? <a href={linkedJob.jobUrl} target="_blank" rel="noreferrer">Posting <Icon name="open" size={12} /></a> : null}
                </div>
                {linkedJob.jobDescription ? (
                  <>
                    <button className="btn btn-link btn-sm" type="button" onClick={() => setShowDescription((current) => !current)}>
                      {showDescription ? "Hide job description" : "Show job description"}
                    </button>
                    {showDescription ? <pre className="linked-job-description">{linkedJob.jobDescription}</pre> : null}
                  </>
                ) : <span className="muted-text">No job description was saved with this application.</span>}
              </div>
            ) : null}
          </div>
        </div>

        {isGoogle ? null : (
          <div className="event-row">
            <Icon name="target" size={18} />
            <div className="event-row-body event-times">
              <label className="field">
                <span className="field-label">Event type</span>
                <select className="select" value={roundType} onChange={(event) => setRoundType(event.target.value as InterviewRoundType)}>
                  {INTERVIEW_ROUND_TYPES.map((value) => <option key={value} value={value}>{ROUND_LABELS[value]}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Outcome</span>
                <select className="select" value={outcome} onChange={(event) => setOutcome(event.target.value as InterviewOutcome)}>
                  {INTERVIEW_OUTCOMES.map((value) => <option key={value} value={value}>{OUTCOME_LABELS[value]}</option>)}
                </select>
              </label>
            </div>
          </div>
        )}

        <div className="event-row">
          <Icon name="location" size={18} />
          <div className="event-row-body">
            <input className="input" aria-label="Location" maxLength={500} placeholder="Add a location or meeting link" value={location} readOnly={!canChangeDetails} onChange={(event) => setLocation(event.target.value)} />
          </div>
        </div>

        <div className="event-row">
          <Icon name="note" size={18} />
          <div className="event-row-body">
            <textarea className="textarea" aria-label="Notes" rows={4} maxLength={20_000} placeholder="Add notes" value={notes} readOnly={!canChangeDetails} onChange={(event) => setNotes(event.target.value)} />
          </div>
        </div>

        {calendarEvent?.htmlLink ? (
          <a className="btn btn-link btn-sm" href={calendarEvent.htmlLink} target="_blank" rel="noreferrer">
            Open in Google Calendar <Icon name="open" size={14} />
          </a>
        ) : null}
        {error ? <MessageBar tone="error">{error}</MessageBar> : null}
      </form>
    </Dialog>
  );
}
