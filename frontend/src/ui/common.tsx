import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "@/theme/theme";
import { Icon, type IconName } from "./Icon";
import { Menu } from "./Popover";

export function Logo({ to = "/", compact = false, inverse = false }: { to?: string; compact?: boolean; inverse?: boolean }) {
  return (
    <Link className={`logo${inverse ? " inverse" : ""}`} to={to} aria-label="Paul home">
      <img src="/paul.svg" alt="" width={compact ? 24 : 28} height={compact ? 24 : 28} />
      <span>Paul</span>
    </Link>
  );
}

export function MessageBar({
  tone = "info",
  children,
  onDismiss,
  action,
}: {
  tone?: "info" | "success" | "warning" | "error";
  children: ReactNode;
  onDismiss?: () => void;
  action?: ReactNode;
}) {
  const icon: IconName = tone === "success" ? "checkCircle" : tone === "warning" ? "warning" : tone === "error" ? "errorCircle" : "info";
  return (
    <div className={`message-bar ${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon name={icon} size={18} />
      <div className="message-bar-text">{children}</div>
      {action}
      {onDismiss ? (
        <button className="btn btn-subtle btn-icon btn-sm" type="button" aria-label="Dismiss message" onClick={onDismiss}>
          <Icon name="dismiss" size={16} />
        </button>
      ) : null}
    </div>
  );
}

export function Spinner({ label, size = "medium" }: { label?: string; size?: "small" | "medium" | "large" }) {
  return (
    <span className={`spinner-wrap spinner-${size}`} role="status">
      <span className="spinner" aria-hidden="true" />
      {label ? <span className="spinner-label">{label}</span> : <span className="sr-only">Loading</span>}
    </span>
  );
}

export function EmptyState({
  icon = "document",
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon"><Icon name={icon} size={28} /></span>
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}

const AVATAR_TONES = ["blue", "teal", "purple", "orange", "pink", "green", "red", "steel"];

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const clean = name.trim() || "?";
  const parts = clean.split(/[\s@._-]+/).filter(Boolean);
  const initials = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || clean.slice(0, 1).toUpperCase();
  let hash = 0;
  for (const character of clean) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  const tone = AVATAR_TONES[hash % AVATAR_TONES.length];
  return (
    <span className={`avatar avatar-${tone}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {initials}
    </span>
  );
}

export function CopyButton({
  value,
  label,
  title,
  className = "",
}: {
  value: string;
  label?: string;
  title?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  function copy() {
    if (!value) return;
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => undefined);
  }

  if (label) {
    return (
      <button className={`btn btn-sm ${className}`} type="button" onClick={copy} disabled={!value} title={title}>
        <Icon name={copied ? "check" : "copy"} size={16} />
        {copied ? "Copied" : label}
      </button>
    );
  }
  return (
    <button
      className={`btn btn-subtle btn-icon btn-sm${copied ? " is-copied" : ""} ${className}`}
      type="button"
      onClick={copy}
      disabled={!value}
      title={copied ? "Copied" : title || "Copy"}
      aria-label={title || "Copy to clipboard"}
    >
      <Icon name={copied ? "check" : "copy"} size={16} />
    </button>
  );
}

export function ThemeMenu({ inverse = false }: { inverse?: boolean }) {
  const { preference, resolved, setPreference } = useTheme();
  return (
    <Menu
      align="end"
      label="Theme"
      items={[
        { heading: "Appearance" },
        { label: "Light", checked: preference === "light", onSelect: () => setPreference("light") },
        { label: "Dark", checked: preference === "dark", onSelect: () => setPreference("dark") },
        { label: "Use system setting", checked: preference === "system", onSelect: () => setPreference("system") },
      ]}
      trigger={(props) => (
        <button
          {...props}
          className={`btn btn-subtle btn-icon${inverse ? " on-brand" : ""}`}
          type="button"
          title={resolved === "dark" ? "Dark theme" : "Light theme"}
          aria-label="Change theme"
        >
          <Icon name={resolved === "dark" ? "moon" : "sun"} />
        </button>
      )}
    />
  );
}

export function Pivot<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="pivot" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="tab"
          aria-selected={item.value === value}
          className={item.value === value ? "pivot-tab active" : "pivot-tab"}
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {item.count !== undefined ? <span className="pivot-count">{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  icon,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: IconName;
}) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        <h1>
          {icon ? <span className="page-header-icon"><Icon name={icon} size={20} /></span> : null}
          {title}
        </h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-header-actions">{actions}</div> : null}
    </header>
  );
}
