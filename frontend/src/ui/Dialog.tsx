import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/* Only the top-most dialog reacts to Escape and traps Tab. */
const openDialogs: string[] = [];

export function Dialog({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = "medium",
  className = "",
  dismissible = true,
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "small" | "medium" | "large" | "xlarge";
  className?: string;
  dismissible?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  const titleId = useId();
  const dialogId = useId();
  onCloseRef.current = onClose;
  dismissibleRef.current = dismissible;

  useEffect(() => {
    openDialogs.push(dialogId);
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = dialogRef.current;
    // React applies autoFocus during commit; keep that choice when it landed inside this dialog.
    if (!dialog?.contains(document.activeElement)) {
      const initialFocus =
        dialog?.querySelector(".dialog-body")?.querySelector<HTMLElement>(FOCUSABLE) ??
        dialog?.querySelector<HTMLElement>(FOCUSABLE);
      initialFocus?.focus();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (openDialogs[openDialogs.length - 1] !== dialogId) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (dismissibleRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const index = openDialogs.lastIndexOf(dialogId);
      if (index >= 0) openDialogs.splice(index, 1);
      if (!openDialogs.length) document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [dialogId]);

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && dismissible) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className={`dialog dialog-${size} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="dialog-header">
          <div className="dialog-heading">
            <h2 id={titleId}>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {dismissible ? (
            <button className="btn btn-subtle btn-icon" type="button" onClick={onClose} aria-label="Close">
              <Icon name="dismiss" />
            </button>
          ) : null}
        </header>
        <div className="dialog-body">{children}</div>
        {footer ? <footer className="dialog-footer">{footer}</footer> : null}
      </section>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Delete",
  busyLabel = "Deleting…",
  tone = "danger",
  onConfirm,
  onCancel,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  busyLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={title}
      size="small"
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <button className="btn" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`} type="button" onClick={() => void confirm()} disabled={busy} autoFocus>
            {busy ? busyLabel : confirmLabel}
          </button>
        </>
      }
    >
      <div className="confirm-body">
        <span className={`confirm-icon ${tone}`}><Icon name={tone === "danger" ? "warning" : "info"} /></span>
        <div>{message}</div>
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </Dialog>
  );
}
