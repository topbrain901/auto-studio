import { APPLICATION_STATUSES, type ApplicationStatus } from "@rorex/shared";

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  TAILORED: "Tailored",
  APPLIED: "Applied",
  SCREENING: "Screening",
  HR_CALL: "HR call",
  TECHNICAL: "Technical",
  FINAL: "Final round",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
  WITHDRAWN: "Withdrawn",
};

export function statusTone(status: ApplicationStatus | string) {
  return `tone-${String(status).toLowerCase().replace("_", "-")}`;
}

export function statusLabel(status: ApplicationStatus | string) {
  return STATUS_LABELS[status as ApplicationStatus] ?? status;
}

export function StatusBadge({ status, count }: { status: ApplicationStatus | string; count?: number }) {
  return (
    <span className={`status-badge ${statusTone(status)}`}>
      <span className="status-dot" aria-hidden="true" />
      {statusLabel(status)}
      {count !== undefined ? <span className="status-badge-count">{count}</span> : null}
    </span>
  );
}

export function StatusSelect({
  value,
  onChange,
  disabled,
}: {
  value: ApplicationStatus;
  onChange: (status: ApplicationStatus) => void;
  disabled?: boolean;
}) {
  return (
    <span className={`status-select ${statusTone(value)}`}>
      <span className="status-dot" aria-hidden="true" />
      <select
        aria-label="Application status"
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const status = event.target.value as ApplicationStatus;
          if (status !== value) onChange(status);
        }}
      >
        {APPLICATION_STATUSES.map((status) => (
          <option key={status} value={status}>{STATUS_LABELS[status]}</option>
        ))}
      </select>
    </span>
  );
}
