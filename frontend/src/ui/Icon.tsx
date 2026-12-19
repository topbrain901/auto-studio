import type { ReactNode } from "react";

/* Line icons drawn on a 20px grid to sit with Fluent-style controls. */
const PATHS = {
  home: <><path d="M3.5 8.5 10 3l6.5 5.5" /><path d="M5 7.5V16.5h3.5v-4.5h3v4.5H15V7.5" /></>,
  list: <><path d="M7 5.5h10M7 10h10M7 14.5h10" /><circle cx="3.75" cy="5.5" r=".6" fill="currentColor" /><circle cx="3.75" cy="10" r=".6" fill="currentColor" /><circle cx="3.75" cy="14.5" r=".6" fill="currentColor" /></>,
  board: <><rect x="2.5" y="3.5" width="4.5" height="13" rx="1.2" /><rect x="8.75" y="3.5" width="4.5" height="9" rx="1.2" /><rect x="15" y="3.5" width="2.5" height="6" rx="1" /></>,
  calendar: <><rect x="2.5" y="4" width="15" height="13" rx="2" /><path d="M2.5 8h15M6.5 2.5v3M13.5 2.5v3" /><path d="M6 11h1.5M9.25 11h1.5M12.5 11H14M6 14h1.5M9.25 14h1.5" /></>,
  plug: <><path d="M7 2.5v4M13 2.5v4" /><path d="M4.5 6.5h11v2.5a5.5 5.5 0 0 1-11 0z" /><path d="M10 14.5v3" /></>,
  settings: <><circle cx="10" cy="10" r="2.5" /><path d="M10 2.5 11.4 4.3l2.2-.6.4 2.3 2.1.9-.9 2.1 1.3 1.8-1.9 1.3.1 2.3-2.3.1-.9 2.1-2-1-1.8 1.4-1.3-1.9-2.3.2-.1-2.3-2.1-.9.9-2.1L3.2 7.9l1.9-1.3-.1-2.3 2.3-.1.9-2.1 2 1z" /></>,
  shield: <><path d="M10 2.5 4 4.8v4.7c0 3.8 2.5 6.1 6 8 3.5-1.9 6-4.2 6-8V4.8z" /><path d="m7.5 10 1.8 1.8 3.3-3.6" /></>,
  search: <><circle cx="8.5" cy="8.5" r="5" /><path d="m12.25 12.25 4.75 4.75" /></>,
  add: <path d="M10 4v12M4 10h12" />,
  filter: <path d="M3 4.5h14l-5.5 6.25v4.75l-3 1.5v-6.25z" />,
  download: <><path d="M10 3v9.5M6 8.75l4 4 4-4" /><path d="M4 16.5h12" /></>,
  upload: <><path d="M10 13V3.5M6 7.25l4-4 4 4" /><path d="M4 16.5h12" /></>,
  refresh: <><path d="M16 10a6 6 0 1 1-1.8-4.3" /><path d="M16 3.5v3.5h-3.5" /></>,
  copy: <><rect x="7" y="7" width="9.5" height="10" rx="1.5" /><path d="M13 7V4.5A1.5 1.5 0 0 0 11.5 3h-6A1.5 1.5 0 0 0 4 4.5v7A1.5 1.5 0 0 0 5.5 13H7" /></>,
  check: <path d="m4 10.5 4 4 8-9" />,
  checkCircle: <><circle cx="10" cy="10" r="7.5" /><path d="m6.75 10.25 2.25 2.25 4.25-4.75" /></>,
  edit: <><path d="M12.5 3.75 16.25 7.5 7.5 16.25H3.75V12.5z" /><path d="m10.75 5.5 3.75 3.75" /></>,
  delete: <><path d="M3.5 5.5h13M8 5.5V3.75h4V5.5" /><path d="M5 5.5l.75 11h8.5l.75-11" /><path d="M8.5 8.5v5M11.5 8.5v5" /></>,
  more: <><circle cx="4.5" cy="10" r="1" fill="currentColor" stroke="none" /><circle cx="10" cy="10" r="1" fill="currentColor" stroke="none" /><circle cx="15.5" cy="10" r="1" fill="currentColor" stroke="none" /></>,
  chevronDown: <path d="m5 7.5 5 5 5-5" />,
  chevronUp: <path d="m5 12.5 5-5 5 5" />,
  chevronLeft: <path d="m12.5 5-5 5 5 5" />,
  chevronRight: <path d="m7.5 5 5 5-5 5" />,
  arrowLeft: <path d="M16 10H4M9 5l-5 5 5 5" />,
  arrowRight: <path d="M4 10h12M11 5l5 5-5 5" />,
  dismiss: <path d="m5 5 10 10M15 5 5 15" />,
  menu: <path d="M3 5.5h14M3 10h14M3 14.5h14" />,
  sun: <><circle cx="10" cy="10" r="3.25" /><path d="M10 2v1.75M10 16.25V18M2 10h1.75M16.25 10H18M4.35 4.35l1.25 1.25M14.4 14.4l1.25 1.25M4.35 15.65l1.25-1.25M14.4 5.6l1.25-1.25" /></>,
  moon: <path d="M16.5 12.25A7 7 0 0 1 7.75 3.5a7 7 0 1 0 8.75 8.75z" />,
  desktop: <><rect x="2.5" y="3.5" width="15" height="10" rx="1.5" /><path d="M7 17h6M10 13.5V17" /></>,
  signOut: <><path d="M8 3.5H4.5v13H8" /><path d="M13 6.5 16.5 10 13 13.5M16.5 10H8" /></>,
  person: <><circle cx="10" cy="6.75" r="3.25" /><path d="M3.75 17c.5-3.25 3-5 6.25-5s5.75 1.75 6.25 5" /></>,
  people: <><circle cx="7.5" cy="7" r="2.75" /><path d="M2.5 16.5c.4-2.75 2.4-4.25 5-4.25s4.6 1.5 5 4.25" /><path d="M12.5 4.6a2.75 2.75 0 0 1 0 4.8M14.5 12.6c1.6.6 2.7 1.9 3 3.9" /></>,
  open: <><path d="M11 3.5h5.5V9" /><path d="m16.5 3.5-7 7" /><path d="M14 11.5v4a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" /></>,
  link: <><path d="M8.5 11.5a3 3 0 0 0 4.25 0l2.5-2.5a3 3 0 0 0-4.25-4.25l-.75.75" /><path d="M11.5 8.5a3 3 0 0 0-4.25 0l-2.5 2.5a3 3 0 0 0 4.25 4.25l.75-.75" /></>,
  phone: <path d="M6 3h2.5l1.25 4-1.75 1.25a9 9 0 0 0 3.75 3.75L13 10.25l4 1.25V14a3 3 0 0 1-3 3A11 11 0 0 1 3 6a3 3 0 0 1 3-3z" />,
  mail: <><rect x="2.5" y="4.5" width="15" height="11" rx="1.5" /><path d="m3 5.5 7 5.5 7-5.5" /></>,
  clock: <><circle cx="10" cy="10" r="7.5" /><path d="M10 5.5V10l3 2" /></>,
  briefcase: <><rect x="2.5" y="6" width="15" height="10.5" rx="1.5" /><path d="M7 6V4.5A1.5 1.5 0 0 1 8.5 3h3A1.5 1.5 0 0 1 13 4.5V6M2.5 10.5h15" /></>,
  target: <><circle cx="10" cy="10" r="7.5" /><circle cx="10" cy="10" r="4" /><circle cx="10" cy="10" r=".75" fill="currentColor" /></>,
  trophy: <><path d="M6 3.5h8v4a4 4 0 0 1-8 0z" /><path d="M6 5H3.5v1a2.5 2.5 0 0 0 2.6 2.5M14 5h2.5v1a2.5 2.5 0 0 1-2.6 2.5" /><path d="M10 11.5v3M7 16.5h6" /></>,
  document: <><path d="M5 2.5h6.5L15 6v11.5H5z" /><path d="M11.5 2.5V6H15M7.5 10h5M7.5 13h5" /></>,
  sparkle: <><path d="M10 2.5 11.3 7l4.2 1.5-4.2 1.5L10 14.5 8.7 10 4.5 8.5 8.7 7z" /><path d="M15.5 13.5l.55 1.45 1.45.55-1.45.55-.55 1.45-.55-1.45-1.45-.55 1.45-.55z" /></>,
  warning: <><path d="M10 3 2.5 16.5h15z" /><path d="M10 8v3.75" /><circle cx="10" cy="14" r=".6" fill="currentColor" /></>,
  info: <><circle cx="10" cy="10" r="7.5" /><path d="M10 9v4.5" /><circle cx="10" cy="6.5" r=".6" fill="currentColor" /></>,
  errorCircle: <><circle cx="10" cy="10" r="7.5" /><path d="M10 6v4.5" /><circle cx="10" cy="13.5" r=".6" fill="currentColor" /></>,
  grip: <><circle cx="7.5" cy="5" r=".9" fill="currentColor" stroke="none" /><circle cx="12.5" cy="5" r=".9" fill="currentColor" stroke="none" /><circle cx="7.5" cy="10" r=".9" fill="currentColor" stroke="none" /><circle cx="12.5" cy="10" r=".9" fill="currentColor" stroke="none" /><circle cx="7.5" cy="15" r=".9" fill="currentColor" stroke="none" /><circle cx="12.5" cy="15" r=".9" fill="currentColor" stroke="none" /></>,
  eye: <><path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" /><circle cx="10" cy="10" r="2.5" /></>,
  key: <><circle cx="6.5" cy="13.5" r="3" /><path d="m8.75 11.25 7.5-7.5M13.5 6.5l2 2M11.5 8.5l1.5 1.5" /></>,
  sort: <path d="M6 3.5v13M3 13.5l3 3 3-3M14 16.5v-13M11 6.5l3-3 3 3" />,
  save: <><path d="M4 3.5h9.5L16.5 6.5V16.5H3.5V4z" /><path d="M6.5 3.5v4h6v-4M6.5 16.5v-5h7v5" /></>,
  views: <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>,
  grid: <><rect x="3" y="3" width="5.5" height="5.5" rx="1" /><rect x="11.5" y="3" width="5.5" height="5.5" rx="1" /><rect x="3" y="11.5" width="5.5" height="5.5" rx="1" /><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1" /></>,
  sync: <><path d="M4 9a6 6 0 0 1 10.5-3.5L16 7" /><path d="M16 3.5V7h-3.5" /><path d="M16 11a6 6 0 0 1-10.5 3.5L4 13" /><path d="M4 16.5V13h3.5" /></>,
  chart: <><path d="M3 16.5h14" /><path d="M5.5 13.5v-4M9 13.5V6M12.5 13.5V9M16 13.5V4.5" /></>,
  note: <><rect x="3.5" y="3" width="13" height="14" rx="1.5" /><path d="M6.5 7h7M6.5 10h7M6.5 13h4" /></>,
  globe: <><circle cx="10" cy="10" r="7.5" /><path d="M2.5 10h15M10 2.5c2.2 2.1 3.2 4.6 3.2 7.5s-1 5.4-3.2 7.5c-2.2-2.1-3.2-4.6-3.2-7.5s1-5.4 3.2-7.5z" /></>,
  lock: <><rect x="4" y="9" width="12" height="8.5" rx="1.5" /><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" /></>,
  question: <><circle cx="10" cy="10" r="7.5" /><path d="M7.75 7.75A2.25 2.25 0 1 1 10.5 10c-.5.15-.5.6-.5 1.25" /><circle cx="10" cy="14" r=".6" fill="currentColor" /></>,
  location: <><path d="M10 17.5s5.5-4.75 5.5-9.25a5.5 5.5 0 0 0-11 0c0 4.5 5.5 9.25 5.5 9.25z" /><circle cx="10" cy="8.25" r="2" /></>,
  panelLeft: <><rect x="2.5" y="3.5" width="15" height="13" rx="1.5" /><path d="M7.5 3.5v13" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 20,
  className,
  title,
}: {
  name: IconName;
  size?: number;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title ? <title>{title}</title> : null}
      {PATHS[name]}
    </svg>
  );
}
