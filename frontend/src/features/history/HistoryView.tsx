import { APPLICATION_STATUSES, type ApplicationStatus, type ResumeEventDto, type ResumeEventQuery } from "@rorex/shared";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { initialFilters, useWorkspace } from "@/app/workspaceState";
import { CGG_SOURCE, companyOf, formatDateTime, formatListDate, isCggAutobid, profileLabel, titleOf } from "@/lib/format";
import { EmptyState, MessageBar, Spinner } from "@/ui/common";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { Menu, type MenuItem } from "@/ui/Popover";
import { STATUS_LABELS, StatusBadge } from "@/ui/Status";
import { ApplicationDetails } from "./ApplicationDetails";
import { CompanyMark } from "./BoardIcon";

const PAGE_SIZES = [25, 50, 100];
const SORT_LABELS: Record<NonNullable<ResumeEventQuery["sort"]>, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  company: "Company A–Z",
  title: "Title A–Z",
};

type FilterChip = { key: keyof ResumeEventQuery; label: string };

function activeChips(filters: Partial<ResumeEventQuery>): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.q) chips.push({ key: "q", label: `Search: ${filters.q}` });
  if (filters.status) chips.push({ key: "status", label: `Status: ${STATUS_LABELS[filters.status]}` });
  if (filters.company) chips.push({ key: "company", label: `Company: ${filters.company}` });
  if (filters.title) chips.push({ key: "title", label: `Title: ${filters.title}` });
  if (filters.jobUrl) chips.push({ key: "jobUrl", label: `URL: ${filters.jobUrl}` });
  if (filters.hasPhone !== undefined) chips.push({ key: "hasPhone", label: filters.hasPhone ? "Has recruiter phone" : "No recruiter phone" });
  if (filters.sourceEvent) chips.push({ key: "sourceEvent", label: "Source: CGG Autobid" });
  if (filters.dateFrom) chips.push({ key: "dateFrom", label: `From ${filters.dateFrom}` });
  if (filters.dateTo) chips.push({ key: "dateTo", label: `To ${filters.dateTo}` });
  return chips;
}

export function HistoryView() {
  const workspace = useWorkspace();
  const { filters, events, total, totalPages, selectedEvent, statusCounts } = { ...workspace, statusCounts: workspace.stats?.statusCounts ?? null };
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [search, setSearch] = useState(filters.q || "");
  const listRef = useRef<HTMLUListElement>(null);
  const page = filters.page || 1;
  const pageSize = filters.pageSize || 50;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const chips = activeChips(filters);
  const allCount = statusCounts ? APPLICATION_STATUSES.reduce((sum, status) => sum + statusCounts[status], 0) : null;

  useEffect(() => {
    setSearch(filters.q || "");
  }, [filters.q]);

  useEffect(() => {
    if (!selectedEvent) return;
    listRef.current?.querySelector<HTMLElement>(`[data-id="${selectedEvent.id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selectedEvent]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void workspace.applyFilters({ ...filters, q: search.trim() });
  }

  function removeChip(key: keyof ResumeEventQuery) {
    const next = { ...filters, [key]: key === "hasPhone" || key === "status" || key === "sourceEvent" ? undefined : "" };
    void workspace.applyFilters(next);
  }

  function onListKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (!events.length) return;
    const index = events.findIndex((row) => row.id === selectedEvent?.id);
    const nextIndex = event.key === "ArrowDown" ? Math.min(events.length - 1, index + 1) : Math.max(0, index - 1);
    const next = events[nextIndex];
    if (next && next.id !== selectedEvent?.id) {
      void workspace.openApplication(next.id, next);
      listRef.current?.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus();
    }
  }

  const viewItems: MenuItem[] = [
    { label: "All applications", icon: "list", onSelect: () => void workspace.resetFilters() },
    ...(workspace.savedFilters.length ? [{ heading: "Saved views" } as MenuItem] : []),
    ...workspace.savedFilters.map((saved): MenuItem => ({ label: saved.name, icon: "filter", onSelect: () => void workspace.applySavedFilter(saved) })),
    { divider: true },
    { label: "Save current view…", icon: "save", onSelect: () => setSaveViewOpen(true) },
  ];

  return (
    <div className="history-view">
      <div className="command-bar" role="toolbar" aria-label="Application commands">
        {workspace.canEdit ? (
          <button className="btn btn-primary" type="button" onClick={workspace.openManualCreate}>
            <Icon name="add" size={18} /> New application
          </button>
        ) : null}
        <form className="search-box command-search" role="search" onSubmit={submitSearch}>
          <Icon name="search" size={16} />
          <input
            type="search"
            placeholder="Search all fields"
            aria-label="Search applications"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </form>
        <button
          className={`btn btn-subtle${filtersOpen ? " is-pressed" : ""}`}
          type="button"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((current) => !current)}
        >
          <Icon name="filter" size={18} /> Filter{chips.length ? <span className="count-badge">{chips.length}</span> : null}
        </button>
        <Menu
          label="Views"
          items={viewItems}
          trigger={(props) => (
            <button {...props} className="btn btn-subtle" type="button">
              <Icon name="views" size={18} /> Views <Icon name="chevronDown" size={14} />
            </button>
          )}
        />
        <Menu
          label="Export"
          items={[
            { label: "Export to CSV", hint: "Title, company, URL and applied date", icon: "document", onSelect: () => void workspace.exportData("csv") },
            { label: "Job URLs", hint: "Plain text list of matching posting links", icon: "link", onSelect: () => void workspace.exportData("urls") },
            { label: "Applied companies", hint: "Unique companies with an applied or later status", icon: "briefcase", onSelect: () => void workspace.exportData("companies") },
          ]}
          trigger={(props) => (
            <button {...props} className="btn btn-subtle" type="button" disabled={Boolean(workspace.exporting)}>
              <Icon name="download" size={18} /> {workspace.exporting ? "Exporting…" : "Export"} <Icon name="chevronDown" size={14} />
            </button>
          )}
        />
        <button className="btn btn-subtle btn-icon" type="button" title="Refresh" aria-label="Refresh" onClick={() => void workspace.refreshAll()}>
          <Icon name="refresh" size={18} />
        </button>
      </div>

      {filtersOpen ? <FilterPanel onClose={() => setFiltersOpen(false)} /> : null}

      {chips.length ? (
        <div className="filter-chips" aria-label="Active filters">
          {chips.map((chip) => (
            <span className="filter-chip" key={chip.key}>
              {chip.label}
              <button type="button" aria-label={`Remove ${chip.label}`} onClick={() => removeChip(chip.key)}>
                <Icon name="dismiss" size={12} />
              </button>
            </span>
          ))}
          <button className="btn btn-link btn-sm" type="button" onClick={() => void workspace.resetFilters()}>Clear all</button>
        </div>
      ) : null}

      <div className={`split-view${selectedEvent ? " has-selection" : ""}`}>
        <section className="list-pane" aria-label="Applications">
          <div className="list-pane-head">
            <select
              className="select select-quiet"
              aria-label="Filter by status"
              value={filters.status || ""}
              onChange={(event) => void workspace.setStatusFilter((event.target.value || undefined) as ApplicationStatus | undefined)}
            >
              <option value="">All statuses{allCount !== null ? ` (${allCount})` : ""}</option>
              {APPLICATION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}{statusCounts ? ` (${statusCounts[status]})` : ""}
                </option>
              ))}
            </select>
            <Menu
              align="end"
              label="Sort"
              items={(Object.keys(SORT_LABELS) as Array<keyof typeof SORT_LABELS>).map((key) => ({
                label: SORT_LABELS[key],
                checked: (filters.sort || "newest") === key,
                onSelect: () => void workspace.applyFilters({ ...filters, sort: key }),
              }))}
              trigger={(props) => (
                <button {...props} className="btn btn-subtle btn-sm" type="button">
                  <Icon name="sort" size={16} /> {SORT_LABELS[filters.sort || "newest"]}
                </button>
              )}
            />
          </div>

          <div className="list-scroll">
            {workspace.listLoading ? <div className="list-loading"><Spinner size="small" /></div> : null}
            {events.length ? (
              <ul className="app-list" ref={listRef} role="listbox" aria-label="Applications" tabIndex={-1} onKeyDown={onListKeyDown}>
                {events.map((event) => (
                  <ApplicationRow
                    key={event.id}
                    event={event}
                    selected={selectedEvent?.id === event.id}
                    showOwner={workspace.managedProfiles.length !== 1}
                    onOpen={() => void workspace.openApplication(event.id, event)}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState
                icon="search"
                title={chips.length ? "No matching applications" : "No applications yet"}
                action={chips.length
                  ? <button className="btn btn-sm" type="button" onClick={() => void workspace.resetFilters()}>Clear filters</button>
                  : workspace.canEdit ? <button className="btn btn-primary btn-sm" type="button" onClick={workspace.openManualCreate}><Icon name="add" size={16} /> New application</button> : undefined}
              >
                {chips.length ? "Try removing a filter or searching for something else." : "Applications saved by the Chrome extension or added here appear in this list."}
              </EmptyState>
            )}
          </div>

          <footer className="list-pane-foot">
            <span>{from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}</span>
            <span className="pager">
              <select className="select select-quiet select-sm" aria-label="Rows per page" value={pageSize} onChange={(event) => void workspace.changePageSize(Number(event.target.value))}>
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} per page</option>)}
              </select>
              <button className="btn btn-subtle btn-icon btn-sm" type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => void workspace.changePage(page - 1)}>
                <Icon name="chevronLeft" size={16} />
              </button>
              <span className="pager-index">{page} / {Math.max(totalPages, 1)}</span>
              <button className="btn btn-subtle btn-icon btn-sm" type="button" aria-label="Next page" disabled={page >= totalPages} onClick={() => void workspace.changePage(page + 1)}>
                <Icon name="chevronRight" size={16} />
              </button>
            </span>
          </footer>
        </section>

        <section className="reading-pane" aria-label="Application details">
          {selectedEvent ? (
            <ApplicationDetails event={selectedEvent} onClose={workspace.closeApplication} closeLabel="Back to list" closeIcon="arrowLeft" />
          ) : workspace.loadingDetailId ? (
            <div className="pane-center"><Spinner label="Opening application…" /></div>
          ) : (
            <div className="pane-center">
              <EmptyState icon="document" title="Select an application to read">
                Pick an item from the list to see its details, job description, resume and events. Use the arrow keys to move between items.
              </EmptyState>
            </div>
          )}
        </section>
      </div>

      {saveViewOpen ? <SaveViewDialog onClose={() => setSaveViewOpen(false)} /> : null}
    </div>
  );
}

function ApplicationRow({
  event,
  selected,
  showOwner,
  onOpen,
}: {
  event: ResumeEventDto;
  selected: boolean;
  showOwner: boolean;
  onOpen: () => void;
}) {
  const workspace = useWorkspace();
  const company = companyOf(event);
  const when = event.appliedAt || event.createdAt;
  return (
    <li
      className={`app-row${selected ? " selected" : ""}`}
      role="option"
      aria-selected={selected}
      data-id={event.id}
      tabIndex={selected ? 0 : -1}
      onClick={onOpen}
      onKeyDown={(key) => {
        if (key.key === "Enter" || key.key === " ") {
          key.preventDefault();
          onOpen();
        }
      }}
    >
      <CompanyMark jobUrl={event.jobUrl} company={company} size={36} />
      <div className="app-row-main">
        <div className="app-row-line">
          <strong className="truncate">{company}</strong>
          <time dateTime={when} title={`${event.appliedAt ? "Applied" : "Added"} ${formatDateTime(when)}`}>{formatListDate(when)}</time>
        </div>
        <div className="app-row-line">
          <span className="truncate app-row-title">{titleOf(event)}</span>
          <StatusBadge status={event.status} />
        </div>
        <div className="app-row-line app-row-meta">
          <span className="truncate">
            {showOwner ? profileLabel(event.owner) : event.resumeFilename}
          </span>
          <span className="app-row-flags">
            {isCggAutobid(event) ? <span className="tag tag-brand tag-xs">CGG</span> : null}
            {event.recruiterPhone ? <Icon name="phone" size={14} title="Recruiter phone saved" /> : null}
            {event.applicationEvents.length ? <Icon name="calendar" size={14} title={`${event.applicationEvents.length} events`} /> : null}
          </span>
        </div>
      </div>
      <span className="app-row-hover" onClick={(click) => click.stopPropagation()}>
        <button
          className="btn btn-subtle btn-icon btn-sm"
          type="button"
          title="Copy interview pack"
          aria-label="Copy interview pack"
          tabIndex={-1}
          onClick={() => {
            void workspace.copyApplicationMaterial(event, "pack")
              .then((text) => navigator.clipboard.writeText(text))
              .then(() => workspace.setNotice("Interview pack copied"))
              .catch(() => undefined);
          }}
        >
          <Icon name="copy" size={16} />
        </button>
        <button
          className="btn btn-subtle btn-icon btn-sm"
          type="button"
          title={event.hasResumeFile ? "Download resume" : "No stored resume"}
          aria-label="Download resume"
          tabIndex={-1}
          disabled={!event.hasResumeFile}
          onClick={() => void workspace.downloadResumeFile(event)}
        >
          <Icon name="download" size={16} />
        </button>
      </span>
    </li>
  );
}

function FilterPanel({ onClose }: { onClose: () => void }) {
  const workspace = useWorkspace();
  const [draft, setDraft] = useState<Partial<ResumeEventQuery>>(workspace.filters);

  function set<K extends keyof ResumeEventQuery>(key: K, value: ResumeEventQuery[K] | undefined) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <form
      className="filter-panel"
      onSubmit={(event) => {
        event.preventDefault();
        void workspace.applyFilters(draft);
        onClose();
      }}
    >
      <div className="filter-grid">
        <label className="field">
          <span className="field-label">Company</span>
          <input className="input" placeholder="Company words" value={draft.company || ""} onChange={(event) => set("company", event.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Job title</span>
          <input className="input" placeholder="Title words" value={draft.title || ""} onChange={(event) => set("title", event.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Job URL</span>
          <input className="input" placeholder="URL words" value={draft.jobUrl || ""} onChange={(event) => set("jobUrl", event.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Status</span>
          <select className="select" value={draft.status || ""} onChange={(event) => set("status", (event.target.value || undefined) as ApplicationStatus | undefined)}>
            <option value="">Any status</option>
            {APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Recruiter phone</span>
          <select
            className="select"
            value={String(draft.hasPhone ?? "")}
            onChange={(event) => set("hasPhone", event.target.value === "" ? undefined : event.target.value === "true")}
          >
            <option value="">Any</option>
            <option value="true">Has phone</option>
            <option value="false">No phone</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Source</span>
          <select
            className="select"
            value={draft.sourceEvent || ""}
            onChange={(event) => set("sourceEvent", (event.target.value || undefined) as ResumeEventQuery["sourceEvent"])}
          >
            <option value="">Any source</option>
            <option value={CGG_SOURCE}>CGG Autobid</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">From</span>
          <input className="input" type="date" value={draft.dateFrom || ""} onChange={(event) => set("dateFrom", event.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">To</span>
          <input className="input" type="date" value={draft.dateTo || ""} onChange={(event) => set("dateTo", event.target.value)} />
        </label>
      </div>
      <div className="filter-panel-actions">
        <button className="btn btn-primary" type="submit">Apply filters</button>
        <button className="btn" type="button" onClick={() => setDraft({ ...initialFilters, pageSize: workspace.filters.pageSize })}>Reset</button>
        <button className="btn btn-subtle" type="button" onClick={onClose}>Close</button>
      </div>
    </form>
  );
}

function SaveViewDialog({ onClose }: { onClose: () => void }) {
  const workspace = useWorkspace();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      await workspace.saveFilter(name.trim());
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the view.");
      setSaving(false);
    }
  }

  return (
    <Dialog
      title="Save view"
      subtitle="Keep the current search, filters and sort order so you can return to them from Views."
      size="small"
      onClose={onClose}
      footer={
        <>
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="save-view-form" disabled={saving || !name.trim()}>{saving ? "Saving…" : "Save"}</button>
        </>
      }
    >
      <form id="save-view-form" onSubmit={(event) => void save(event)}>
        <label className="field">
          <span className="field-label">View name</span>
          <input className="input" autoFocus required maxLength={80} placeholder="e.g. Remote backend roles" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        {error ? <MessageBar tone="error">{error}</MessageBar> : null}
      </form>
    </Dialog>
  );
}
