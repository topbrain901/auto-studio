import {
  APPLICATION_STATUSES,
  isAppliedStatus,
  type ApplicationStatus,
  type ManualResumeEventInput,
  type ProfileSummary,
  type ResumeEventDto,
} from "@rorex/shared";
import { type FormEvent, useId, useRef, useState } from "react";
import { profileLabel } from "@/lib/format";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { STATUS_LABELS } from "@/ui/Status";

type FormState = {
  companyName: string;
  jobTitle: string;
  status: ApplicationStatus;
  appliedAt: string;
  resumeFilename: string;
  jobUrl: string;
  recruiterName: string;
  recruiterEmail: string;
  recruiterPhone: string;
  notes: string;
  jobDescription: string;
};

const MAX_RESUME_BYTES = 6 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function toDatetimeLocal(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function initialState(event: ResumeEventDto | null): FormState {
  return {
    companyName: event?.companyName || event?.extractedCompanyName || "",
    jobTitle: event?.jobTitle || event?.extractedJobTitle || "",
    status: event?.status || "APPLIED",
    appliedAt: toDatetimeLocal(event?.appliedAt || null),
    resumeFilename: event?.resumeFilename || "",
    jobUrl: event?.jobUrl || "",
    recruiterName: event?.recruiterName || "",
    recruiterEmail: event?.recruiterEmail || "",
    recruiterPhone: event?.recruiterPhone || "",
    notes: event?.notes || "",
    jobDescription: event?.jobDescription || "",
  };
}

function buildPayload(state: FormState): ManualResumeEventInput {
  const resumeFilename = state.resumeFilename.trim();
  return {
    companyName: state.companyName.trim(),
    jobTitle: state.jobTitle.trim(),
    status: state.status,
    appliedAt: state.appliedAt ? new Date(state.appliedAt).toISOString() : null,
    resumeFilename: resumeFilename || undefined,
    jobUrl: state.jobUrl.trim(),
    recruiterName: state.recruiterName.trim() || null,
    recruiterEmail: state.recruiterEmail.trim() || null,
    recruiterPhone: state.recruiterPhone.trim(),
    notes: state.notes.trim() || null,
    jobDescription: state.jobDescription,
  };
}

function readResumeFile(file: File): Promise<NonNullable<ManualResumeEventInput["resumeFile"]>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected resume."));
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.slice(result.indexOf(",") + 1);
      if (!base64) {
        reject(new Error("The selected resume is empty."));
        return;
      }
      resolve({ filename: file.name, mimeType: file.type || DOCX_MIME, base64 });
    };
    reader.readAsDataURL(file);
  });
}

export function ApplicationFormDialog({
  mode,
  event,
  ownerChoices,
  defaultOwnerId,
  onClose,
  onCreate,
  onUpdate,
}: {
  mode: "create" | "edit";
  event: ResumeEventDto | null;
  ownerChoices: ProfileSummary[];
  defaultOwnerId?: string;
  onClose: () => void;
  onCreate: (payload: ManualResumeEventInput) => Promise<void>;
  onUpdate: (id: string, payload: ManualResumeEventInput) => Promise<void>;
}) {
  const formId = useId();
  const [state, setState] = useState<FormState>(() => initialState(event));
  const [ownerId, setOwnerId] = useState(defaultOwnerId || ownerChoices[0]?.id || "");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setState((current) => ({ ...current, [key]: value }));
  }

  function chooseFile(file: File | null) {
    setError("");
    if (file && !file.name.toLowerCase().endsWith(".docx")) {
      setResumeFile(null);
      setError("Choose a Word (.docx) resume.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (file && file.size > MAX_RESUME_BYTES) {
      setResumeFile(null);
      setError("The resume file must be 6 MB or smaller.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setResumeFile(file);
    if (file) update("resumeFilename", file.name);
  }

  async function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = buildPayload(state);
      if (resumeFile) payload.resumeFile = await readResumeFile(resumeFile);
      if (mode === "edit" && event) await onUpdate(event.id, payload);
      else {
        if (ownerId) payload.profileId = ownerId;
        await onCreate(payload);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the application.");
      setSaving(false);
    }
  }

  return (
    <Dialog
      title={mode === "edit" ? "Edit application" : "New application"}
      subtitle={mode === "edit" ? "Changes are saved to this application's history." : "Record a role you tailored a resume for or applied to."}
      size="large"
      onClose={onClose}
      dismissible={!saving}
      footer={
        <>
          <button className="btn" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" type="submit" form={formId} disabled={saving}>
            {saving ? "Saving…" : mode === "edit" ? "Save changes" : "Add application"}
          </button>
        </>
      }
    >
      <form id={formId} className="form-sections" onSubmit={(formEvent) => void submit(formEvent)}>
        <fieldset className="form-section">
          <legend>Role</legend>
          <div className="form-grid">
            {mode === "create" && ownerChoices.length > 1 ? (
              <label className="field span-2">
                <span className="field-label">Profile</span>
                <select className="select" value={ownerId} onChange={(change) => setOwnerId(change.target.value)}>
                  {ownerChoices.map((profile) => (
                    <option key={profile.id} value={profile.id}>{profileLabel(profile)}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="field">
              <span className="field-label">Company <span className="required">*</span></span>
              <input className="input" required value={state.companyName} onChange={(change) => update("companyName", change.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Job title <span className="required">*</span></span>
              <input className="input" required value={state.jobTitle} onChange={(change) => update("jobTitle", change.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Status</span>
              <select
                className="select"
                value={state.status}
                onChange={(change) => {
                  const status = change.target.value as ApplicationStatus;
                  setState((current) => ({ ...current, status, appliedAt: isAppliedStatus(status) ? current.appliedAt : "" }));
                }}
              >
                {APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Applied on</span>
              <input
                className="input"
                type="datetime-local"
                value={state.appliedAt}
                disabled={!isAppliedStatus(state.status)}
                onChange={(change) => update("appliedAt", change.target.value)}
              />
            </label>
            <label className="field span-2">
              <span className="field-label">Job posting URL</span>
              <input className="input" inputMode="url" placeholder="https://" value={state.jobUrl} onChange={(change) => update("jobUrl", change.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Resume</legend>
          <div className="form-grid">
            <div className="field span-2">
              <span className="field-label">Resume file</span>
              <label className="file-drop">
                <Icon name="upload" size={20} />
                <span>
                  <strong>{resumeFile ? resumeFile.name : "Choose a .docx file"}</strong>
                  <small>{resumeFile ? `${(resumeFile.size / 1024).toFixed(0)} KB` : "Word document up to 6 MB. It can be previewed and downloaded later."}</small>
                </span>
                <input
                  ref={fileInputRef}
                  className="sr-only"
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(change) => chooseFile(change.target.files?.[0] || null)}
                />
              </label>
            </div>
            <label className="field span-2">
              <span className="field-label">File name</span>
              <input className="input" placeholder="Generated when left blank" value={state.resumeFilename} onChange={(change) => update("resumeFilename", change.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Recruiter</legend>
          <div className="form-grid three">
            <label className="field">
              <span className="field-label">Name</span>
              <input className="input" value={state.recruiterName} onChange={(change) => update("recruiterName", change.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Email</span>
              <input className="input" type="email" value={state.recruiterEmail} onChange={(change) => update("recruiterEmail", change.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Phone</span>
              <input className="input" value={state.recruiterPhone} onChange={(change) => update("recruiterPhone", change.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Details</legend>
          <div className="form-grid">
            <label className="field span-2">
              <span className="field-label">Notes</span>
              <textarea className="textarea" rows={3} value={state.notes} onChange={(change) => update("notes", change.target.value)} />
            </label>
            <label className="field span-2">
              <span className="field-label">Job description</span>
              <textarea className="textarea" rows={6} value={state.jobDescription} onChange={(change) => update("jobDescription", change.target.value)} />
            </label>
          </div>
        </fieldset>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
      </form>
    </Dialog>
  );
}
