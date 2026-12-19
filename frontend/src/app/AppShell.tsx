import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Avatar, Logo, ThemeMenu } from "@/ui/common";
import { Icon, type IconName } from "@/ui/Icon";
import { Popover } from "@/ui/Popover";

const NAV_KEY = "paul_nav_collapsed";

const NAV_ITEMS: Array<{ to: string; label: string; icon: IconName }> = [
  { to: "/dashboard/overview", label: "Home", icon: "home" },
  { to: "/dashboard/history", label: "Applications", icon: "list" },
  { to: "/dashboard/progress", label: "Pipeline", icon: "board" },
  { to: "/dashboard/calendar", label: "Calendar", icon: "calendar" },
];

const NAV_TOOLS: Array<{ to: string; label: string; icon: IconName }> = [
  { to: "/dashboard/extension", label: "Extension", icon: "plug" },
  { to: "/dashboard/settings", label: "Settings", icon: "settings" },
];

export type ShellUser = { name: string; email: string; role?: string };

export function AppShell({
  user,
  isAdmin,
  onSignOut,
  onSearch,
  headerExtra,
  children,
}: {
  user: ShellUser | null;
  isAdmin: boolean;
  onSignOut: () => void;
  onSearch?: (query: string) => void;
  headerExtra?: ReactNode;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(NAV_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  function toggleNav() {
    if (window.matchMedia("(max-width: 860px)").matches) {
      setMobileOpen((current) => !current);
      return;
    }
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(NAV_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch?.(query.trim());
  }

  const navLink = (item: { to: string; label: string; icon: IconName }) => (
    <NavLink
      key={item.to}
      to={item.to}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
    >
      <Icon name={item.icon} />
      <span className="nav-label">{item.label}</span>
    </NavLink>
  );

  return (
    <div className={`app${collapsed ? " nav-collapsed" : ""}${mobileOpen ? " nav-mobile-open" : ""}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="suite-header">
        <button className="btn btn-subtle btn-icon on-brand" type="button" onClick={toggleNav} aria-label="Toggle navigation" title="Toggle navigation">
          <Icon name="menu" />
        </button>
        <Logo to="/dashboard" inverse />
        <span className="suite-divider" aria-hidden="true" />
        <span className="suite-app-name">Job search workspace</span>
        {onSearch ? (
          <form className="suite-search" role="search" onSubmit={submitSearch}>
            <Icon name="search" size={16} />
            <input
              type="search"
              placeholder="Search applications, companies, roles"
              aria-label="Search applications"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </form>
        ) : <span className="suite-spacer" />}
        <div className="suite-actions">
          {headerExtra}
          <ThemeMenu inverse />
          {user ? <AccountMenu user={user} isAdmin={isAdmin} onSignOut={onSignOut} /> : null}
        </div>
      </header>

      <nav className="nav-pane" aria-label="Main">
        <div className="nav-section">
          {NAV_ITEMS.map(navLink)}
        </div>
        <div className="nav-section nav-section-bottom">
          <span className="nav-heading">Tools</span>
          {NAV_TOOLS.map(navLink)}
          {isAdmin ? navLink({ to: "/admin", label: "Access control", icon: "shield" }) : null}
        </div>
      </nav>
      <button className="nav-scrim" type="button" aria-label="Close navigation" tabIndex={-1} onClick={() => setMobileOpen(false)} />

      <main className="app-content" id="main-content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function AccountMenu({ user, isAdmin, onSignOut }: { user: ShellUser; isAdmin: boolean; onSignOut: () => void }) {
  return (
    <Popover
      align="end"
      label="Account"
      className="account-card"
      trigger={(props) => (
        <button {...props} className="account-trigger" type="button" aria-label={`Account: ${user.name}`} title={user.email}>
          <Avatar name={user.name || user.email} size={30} />
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="account-card-head">
            <span className="account-card-brand">Paul</span>
            <button className="btn btn-subtle btn-sm" type="button" onClick={() => { close(); onSignOut(); }}>
              Sign out
            </button>
          </div>
          <div className="account-card-persona">
            <Avatar name={user.name || user.email} size={56} />
            <div>
              <strong>{user.name}</strong>
              <span>{user.email}</span>
              {user.role ? <span className={`role-tag${user.role === "admin" ? " admin" : ""}`}>{user.role === "admin" ? "Administrator" : "Member"}</span> : null}
            </div>
          </div>
          <div className="account-card-links">
            <Link to="/dashboard/settings" onClick={close}><Icon name="settings" size={16} /> Settings</Link>
            {isAdmin ? <Link to="/admin" onClick={close}><Icon name="shield" size={16} /> Access control</Link> : null}
            <button type="button" onClick={() => { close(); onSignOut(); }}><Icon name="signOut" size={16} /> Sign out</button>
          </div>
        </>
      )}
    </Popover>
  );
}
