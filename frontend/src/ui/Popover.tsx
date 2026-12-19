import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";

type TriggerProps = {
  "aria-expanded": boolean;
  "aria-haspopup": "menu" | "dialog";
  "aria-controls": string;
  onClick: () => void;
};

export function Popover({
  trigger,
  children,
  align = "start",
  kind = "dialog",
  className = "",
  label,
}: {
  trigger: (props: TriggerProps, open: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  kind?: "menu" | "dialog";
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        rootRef.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    const first = surfaceRef.current?.querySelector<HTMLElement>(
      kind === "menu" ? '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])' : "input, button, select, textarea",
    );
    first?.focus();
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [kind, open]);

  function onSurfaceKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (kind !== "menu" || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    event.preventDefault();
    const items = Array.from(
      surfaceRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])') ?? [],
    );
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  const close = () => setOpen(false);

  return (
    <span className="popover-root" ref={rootRef}>
      {trigger({
        "aria-expanded": open,
        "aria-haspopup": kind,
        "aria-controls": id,
        onClick: () => setOpen((current) => !current),
      }, open)}
      {open ? (
        <div
          ref={surfaceRef}
          id={id}
          className={`popover popover-${align} ${className}`}
          role={kind === "menu" ? "menu" : "dialog"}
          aria-label={label}
          onKeyDown={onSurfaceKeyDown}
        >
          {children(close)}
        </div>
      ) : null}
    </span>
  );
}

export type MenuItem =
  | {
      label: string;
      icon?: IconName;
      onSelect: () => void;
      danger?: boolean;
      disabled?: boolean;
      checked?: boolean;
      hint?: string;
    }
  | { divider: true }
  | { heading: string };

export function Menu({
  items,
  trigger,
  align = "start",
  label,
}: {
  items: MenuItem[];
  trigger: (props: TriggerProps, open: boolean) => ReactNode;
  align?: "start" | "end";
  label?: string;
}) {
  return (
    <Popover trigger={trigger} align={align} kind="menu" className="menu" label={label}>
      {(close) => items.map((item, index) => {
        if ("divider" in item) return <div className="menu-divider" role="separator" key={`d${index}`} />;
        if ("heading" in item) return <div className="menu-heading" key={`h${index}`}>{item.heading}</div>;
        const radio = item.checked !== undefined;
        return (
          <button
            key={`${item.label}${index}`}
            type="button"
            role={radio ? "menuitemradio" : "menuitem"}
            aria-checked={radio ? item.checked : undefined}
            className={`menu-item${item.danger ? " danger" : ""}`}
            disabled={item.disabled}
            onClick={() => {
              close();
              item.onSelect();
            }}
          >
            <span className="menu-item-icon">
              {radio ? (item.checked ? <Icon name="check" size={16} /> : null) : item.icon ? <Icon name={item.icon} size={16} /> : null}
            </span>
            <span className="menu-item-label">
              {item.label}
              {item.hint ? <small>{item.hint}</small> : null}
            </span>
          </button>
        );
      })}
    </Popover>
  );
}
