import type { ResumeEventDto } from "@rorex/shared";
import { useEffect, useState } from "react";
import { useWorkspace, type CopyMode } from "@/app/workspaceState";
import {
  companyOf,
  formatBytes,
  formatDateTime,
  formatEnum,
  isCggAutobid,
  profileLabel,
  resumeFileTypeLabel,
  titleOf,
} from "@/lib/format";
import { Avatar, CopyButton, EmptyState, Pivot, Spinner } from "@/ui/common";
import { Icon } from "@/ui/Icon";
import { Menu } from "@/ui/Popover";
import { StatusBadge, StatusSelect } from "@/ui/Status";
import { CompanyMark } from "./BoardIcon";
import { ResumePreview } from "./ResumePreview";

type Tab = "details" | "description" | "resume" | "events";

const COPY_LABELS: Record<CopyMode, string> = {
  jd: "Job description copied",
  resume: "Resume text copied",
  pack: "Job description, resume and prompt copied",
};

export function ApplicationDetails({
  event,
  onClose,
  closeLabel = "Close",
  closeIcon = "dismiss",
}: {
  event: ResumeEventDto;
  onClose: () => void;
  closeLabel?: string;
  closeIcon?: "dismiss" | "arrowLeft";
}) {
  const workspace = useWorkspace();
  const [tab, setTab] = useState<Tab>("details");
  const canEdit = workspace.isAdmin || event.owner.id === workspace.user?.id;
  const company = companyOf(event);
  const title = titleOf(event);
  const isLoading = workspace.loadingDetailId === event.id;
  const fileType = resumeFileTypeLabel(event);
  const downloading = workspace.downloadingEventId === event.id;

  useEffect(() => {
    setTab("details");
  }, [event.id]);

  async function copy(mode: CopyMode) {
    try {
      const text = await workspace.copyApplicationMaterial(event, mode);
      await navigator.clipboard.writeText(text);
      workspace.setNotice(COPY_LABELS[mode]);
    } catch {
      // copyApplicationMaterial already reports the reason.
    }
  }

  return (
    <article className="details" aria-label={`${company} application`}>
      <header className="details-header">
        <div className="details-topline">
          <button className="btn btn-subtle btn-icon details-close" type="button" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
            <Icon name={closeIcon} />
          </button>
          <div className="details-commands">
            <Menu
              align="end"
              label="Copy material"
              items={[
                { label: "Job description", icon: "document", onSelect: () => void copy("jd") },
                { label: "Resume text", icon: "note", onSelect: () => void copy("resume") },
                { divider: true },
                { label: "Interview pack", hint: "Job description + resume + interview prompt", icon: "sparkle", onSelect: () => void copy("pack") },
              ]}
              trigger={(props) => (
                <button {...props} className="btn btn-subtle" type="button">
                  <Icon name="copy" size={18} /> <span className="hide-sm">Copy</span> <Icon name="chevronDown" size={14} />
                </button>
              )}
            />
            <button
              className="btn btn-subtle"
              type="button"
              disabled={!event.hasResumeFile || downloading}
              title={event.hasResumeFile ? `Download the ${fileType}` : "No stored resume file"}
              onClick={() => void workspace.downloadResumeFile(event)}
            >
              <Icon name="download" size={18} /> <span className="hide-sm">{downloading ? "Downloading…" : fileType}</span>
            </button>
            {canEdit ? (
              <>
                <button className="btn btn-subtle" type="button" onClick={() => workspace.openManualEdit(event)}>
                  <Icon name="edit" size={18} /> <span className="hide-sm">Edit</span>
                </button>
                <button className="btn btn-subtle danger-text" type="button" onClick={() => workspace.requestDelete(event)}>
                  <Icon name="delete" size={18} /> <span className="hide-sm">Delete</span>
                </button>
              </>
            ) : null}
          </div>
        </div>

        <div className="details-title">
          <CompanyMark jobUrl={event.jobUrl} company={company} size={44} />
          <div>
            <h2>{company}</h2>
            {event.jobUrl ? (
              <a className="details-role" href={event.jobUrl} target="_blank" rel="noreferrer">
                {title} <Icon name="open" size={14} />
              </a>
            ) : <span className="details-role">{title}</span>}
          </div>
        </div>

        <div className="details-meta">
          <span className="persona-inline">
            <Avatar name={profileLabel(event.owner)} size={20} />
            {profileLabel(event.owner)}
          </span>
          <span>Added {formatDateTime(event.createdAt)}</span>
          {isCggAutobid(event) ? <span className="tag tag-brand">CGG Autobid</span> : null}
          {isLoading ? <Spinner size="small" label="Refreshing" /> : null}
        </div>

        <div className="details-status">
          {canEdit
            ? <StatusSelect value={event.status} onChange={(status) => void workspace.updateApplication(event.id, { status })} />
            : <StatusBadge status={event.status} />}
          {event.statusUpdatedAt ? <span className="muted-text">Updated {formatDateTime(event.statusUpdatedAt)}</span> : null}
        </div>

        <Pivot<Tab>
          label="Application sections"
          value={tab}
          onChange={setTab}
          items={[
            { value: "details", label: "Details" },
            { value: "description", label: "Job description" },
            { value: "resume", label: "Resume" },
            { value: "events", label: "Events", count: event.applicationEvents.length },
          ]}
        />
      </header>

      <div className="details-body">
        {tab === "details" ? <DetailsTab event={event} canEdit={canEdit} /> : null}
        {tab === "description" ? (
          event.jobDescription ? (
            <section className="reading-block">
              <div className="reading-block-head">
                <h3>Job description</h3>
                <CopyButton value={event.jobDescription} label="Copy" />
              </div>
              <div className="prose">{event.jobDescription}</div>
            </section>
          ) : <EmptyState icon="document" title="No job description">The extension didn't capture a description for this role.</EmptyState>
        ) : null}
        {tab === "resume" ? (
          <section className="reading-block">
            <div className="file-card">
              <span className={`file-type ${fileType.toLowerCase()}`}>{fileType}</span>
              <div>
                <strong>{event.resumeFilename}</strong>
                <span className="muted-text">
                  {event.hasResumeFile
                    ? `${formatBytes(event.resumeFileSize)}${event.resumeStoredAt ? ` · stored ${formatDateTime(event.resumeStoredAt)}` : ""}`
                    : "File not stored"}
                </span>
              </div>
              <CopyButton value={event.resumeFilename} title="Copy file name" />
              <button className="btn btn-sm" type="button" disabled={!event.hasResumeFile || downloading} onClick={() => void workspace.downloadResumeFile(event)}>
                <Icon name="download" size={16} /> Download
              </button>
            </div>
            <ResumePreview eventId={event.id} available={event.hasResumeFile} filename={event.resumeFilename} mimeType={event.resumeMimeType} />
          </section>
        ) : null}
        {tab === "events" ? <EventsTab event={event} canEdit={canEdit} /> : null}
      </div>
    </article>
  );
}

function DetailsTab({ event, canEdit }: { event: ResumeEventDto; canEdit: boolean }) {
  const workspace = useWorkspace();
  const [recruiterName, setRecruiterName] = useState(event.recruiterName || "");
  const [recruiterEmail, setRecruiterEmail] = useState(event.recruiterEmail || "");
  const [recruiterPhone, setRecruiterPhone] = useState(event.recruiterPhone || "");
  const [notes, setNotes] = useState(event.notes || "");
  const [savingContact, setSavingContact] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  useEffect(() => {
    setRecruiterName(event.recruiterName || "");
    setRecruiterEmail(event.recruiterEmail || "");
    setRecruiterPhone(event.recruiterPhone || "");
    setNotes(event.notes || "");
    // Reset local edits only when a different application is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  const contactDirty =
    recruiterName !== (event.recruiterName || "") ||
    recruiterEmail !== (event.recruiterEmail || "") ||
    recruiterPhone !== (event.recruiterPhone || "");
  const notesDirty = notes !== (event.notes || "");

  async function saveContact() {
    setSavingContact(true);
    await workspace.updateApplication(event.id, {
      recruiterName: recruiterName.trim() || null,
      recruiterEmail: recruiterEmail.trim() || null,
      recruiterPhone: recruiterPhone.trim(),
    });
    setSavingContact(false);
  }

  async function saveNotes() {
    setSavingNotes(true);
    await workspace.updateApplication(event.id, { notes: notes.trim() || null });
    setSavingNotes(false);
  }

  return (
    <>
      <section className="reading-block">
        <h3>Overview</h3>
        <dl className="property-grid">
          <div>
            <dt>Applied</dt>
            <dd>{event.appliedAt ? formatDateTime(event.appliedAt) : <span className="muted-text">Not applied yet</span>}</dd>
          </div>
          <div>
            <dt>Resume downloaded</dt>
            <dd>{formatDateTime(event.createdAt)}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{isCggAutobid(event) ? "CGG Autobid" : <span className="mono">{event.sourceEvent}</span>}</dd>
          </div>
          <div>
            <dt>Stored file</dt>
            <dd>
              {event.hasResumeFile
                ? <span className="tag tag-success">{resumeFileTypeLabel(event)} · {formatBytes(event.resumeFileSize)}</span>
                : <span className="tag tag-warning">Not stored</span>}
            </dd>
          </div>
          <div className="span-2">
            <dt>Job posting</dt>
            <dd className="with-copy">
              {event.jobUrl
                ? <a className="truncate" href={event.jobUrl} target="_blank" rel="noreferrer">{event.jobUrl}</a>
                : <span className="muted-text">Not captured</span>}
              {event.jobUrl ? <CopyButton value={event.jobUrl} title="Copy link" /> : null}
            </dd>
          </div>
          <div className="span-2">
            <dt>Resume file</dt>
            <dd className="with-copy">
              <span className="mono truncate">{event.resumeFilename}</span>
              <CopyButton value={event.resumeFilename} title="Copy file name" />
            </dd>
          </div>
          <div className="span-2">
            <dt>Keywords</dt>
            <dd>
              {event.keywords.length ? (
                <span className="chip-row">
                  {event.keywords.map((keyword) => <span className="chip" key={keyword}>{keyword}</span>)}
                  <CopyButton value={event.keywords.join(", ")} title="Copy all keywords" />
                </span>
              ) : <span className="muted-text">None</span>}
            </dd>
          </div>
        </dl>
      </section>

      <section className="reading-block">
        <div className="reading-block-head">
          <h3>Recruiter</h3>
          {canEdit && contactDirty ? (
            <div className="inline-actions">
              <button className="btn btn-sm" type="button" onClick={() => {
                setRecruiterName(event.recruiterName || "");
                setRecruiterEmail(event.recruiterEmail || "");
                setRecruiterPhone(event.recruiterPhone || "");
              }}>Discard</button>
              <button className="btn btn-primary btn-sm" type="button" disabled={savingContact} onClick={() => void saveContact()}>
                {savingContact ? "Saving…" : "Save"}
              </button>
            </div>
          ) : null}
        </div>
        <div className="contact-grid">
          <label className="field">
            <span className="field-label"><Icon name="person" size={14} /> Name</span>
            <span className="input-with-action">
              <input className="input" readOnly={!canEdit} placeholder="Recruiter name" value={recruiterName} onChange={(change) => setRecruiterName(change.target.value)} />
              <CopyButton value={recruiterName} title="Copy name" />
            </span>
          </label>
          <label className="field">
            <span className="field-label"><Icon name="mail" size={14} /> Email</span>
            <span className="input-with-action">
              <input className="input" readOnly={!canEdit} type="email" placeholder="recruiter@company.com" value={recruiterEmail} onChange={(change) => setRecruiterEmail(change.target.value)} />
              <CopyButton value={recruiterEmail} title="Copy email" />
            </span>
          </label>
          <label className="field">
            <span className="field-label"><Icon name="phone" size={14} /> Phone</span>
            <span className="input-with-action">
              <input className="input" readOnly={!canEdit} placeholder="(555) 123-4567" value={recruiterPhone} onChange={(change) => setRecruiterPhone(change.target.value)} />
              <CopyButton value={recruiterPhone} title="Copy phone" />
            </span>
          </label>
        </div>
      </section>

      <section className="reading-block">
        <div className="reading-block-head">
          <h3>Notes</h3>
          {canEdit && notesDirty ? (
            <div className="inline-actions">
              <button className="btn btn-sm" type="button" onClick={() => setNotes(event.notes || "")}>Discard</button>
              <button className="btn btn-primary btn-sm" type="button" disabled={savingNotes} onClick={() => void saveNotes()}>
                {savingNotes ? "Saving…" : "Save"}
              </button>
            </div>
          ) : null}
        </div>
        <textarea
          className="textarea"
          readOnly={!canEdit}
          rows={4}
          placeholder={canEdit ? "Salary range, who you spoke to, next steps…" : "No notes."}
          value={notes}
          onChange={(change) => setNotes(change.target.value)}
        />
      </section>
    </>
  );
}

function EventsTab({ event, canEdit }: { event: ResumeEventDto; canEdit: boolean }) {
  const workspace = useWorkspace();
  const events = [...event.applicationEvents].sort(
    (left, right) => new Date(left.startAt).getTime() - new Date(right.startAt).getTime(),
  );
  const now = Date.now();
  return (
    <section className="reading-block">
      <div className="reading-block-head">
        <h3>Interviews and events</h3>
        {canEdit ? (
          <button className="btn btn-sm" type="button" onClick={() => workspace.openEventEditor(event)}>
            <Icon name="add" size={16} /> Add event
          </button>
        ) : null}
      </div>
      {events.length ? (
        <ol className="timeline">
          {events.map((item) => {
            const past = new Date(item.endAt ?? item.startAt).getTime() < now;
            return (
              <li key={item.id} className={past ? "past" : "upcoming"}>
                <span className="timeline-dot" aria-hidden="true" />
                <button
                  className="timeline-card"
                  type="button"
                  disabled={!canEdit}
                  onClick={() => workspace.openEventEditor(event, item)}
                >
                  <span className="timeline-when">
                    {new Date(item.startAt).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </span>
                  <strong>{item.title}</strong>
                  <span className="timeline-meta">
                    <span className="tag">{formatEnum(item.roundType)}</span>
                    <span className={`tag outcome-${item.outcome.toLowerCase()}`}>{formatEnum(item.outcome)}</span>
                    {item.location ? <span className="muted-text"><Icon name="location" size={14} /> {item.location}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <EmptyState icon="calendar" title="No events yet" action={canEdit ? (
          <button className="btn btn-primary btn-sm" type="button" onClick={() => workspace.openEventEditor(event)}>
            <Icon name="add" size={16} /> Schedule an event
          </button>
        ) : undefined}>
          Track screenings, interviews and follow-ups for this application.
        </EmptyState>
      )}
    </section>
  );
}
