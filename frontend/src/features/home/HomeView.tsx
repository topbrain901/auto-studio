import { APPLICATION_STATUSES, type ApplicationStatus } from "@rorex/shared";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useWorkspace } from "@/app/workspaceState";
import { formatRelativeDate } from "@/lib/format";
import { EmptyState, Pivot } from "@/ui/common";
import { Icon, type IconName } from "@/ui/Icon";
import { STATUS_LABELS, StatusBadge, statusTone } from "@/ui/Status";

function parseDay(dateKey: string) {
  const [year, month, day] = dateKey.split("-");
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

function formatDay(dateKey: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(parseDay(dateKey));
}

function axisMax(value: number) {
  if (value <= 4) return 4;
  const rawStep = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  return Math.ceil(rawStep / magnitude) * magnitude * 4;
}

function share(count: number, total: number) {
  if (!total || count <= 0) return "0%";
  const pct = (count / total) * 100;
  if (pct < 1) return "<1%";
  if (pct < 10) return `${pct.toFixed(1)}%`;
  return `${Math.round(pct)}%`;
}

const ACTIVE_STAGES: ApplicationStatus[] = ["SCREENING", "HR_CALL", "TECHNICAL", "FINAL"];

export function HomeView() {
  const workspace = useWorkspace();
  const navigate = useNavigate();
  const { stats } = workspace;
  const name = workspace.user?.displayName || workspace.user?.email.split("@")[0] || "there";
  const firstName = name.split(/\s|@/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const today = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());

  if (!stats) {
    return (
      <div className="page">
        <EmptyState icon="chart" title="No data yet">Your dashboard fills in as applications are tracked.</EmptyState>
      </div>
    );
  }

  const inInterviews = ACTIVE_STAGES.reduce((sum, status) => sum + stats.statusCounts[status], 0);
  const phoneRate = stats.totalEvents ? Math.round((stats.withRecruiterPhone / stats.totalEvents) * 100) : 0;

  return (
    <div className="page home">
      <header className="home-hero">
        <div>
          <span className="eyebrow">{today}</span>
          <h1>{greeting}, {firstName}</h1>
          <p>Here's where your job search stands across {workspace.managedProfiles.length > 1 ? `${workspace.managedProfiles.length} profiles` : "your profile"}.</p>
        </div>
        <div className="home-hero-actions">
          <button className="btn" type="button" onClick={() => navigate("/dashboard/calendar")}>
            <Icon name="calendar" size={18} /> Calendar
          </button>
          {workspace.canEdit ? (
            <button className="btn btn-primary" type="button" onClick={workspace.openManualCreate}>
              <Icon name="add" size={18} /> New application
            </button>
          ) : null}
        </div>
      </header>

      <div className="kpi-grid">
        <Kpi icon="calendar" tone="blue" label="This week" value={stats.eventsThisWeek} hint={`${stats.eventsToday} today`} />
        <Kpi icon="chart" tone="teal" label="This month" value={stats.eventsThisMonth} hint={`${stats.avgPerDay} per day on average`} />
        <Kpi icon="people" tone="purple" label="In interviews" value={inInterviews} hint="Screening to final round" onClick={() => navigate("/dashboard/progress")} />
        <Kpi icon="trophy" tone="green" label="Offers" value={stats.statusCounts.OFFER} hint="All time" onClick={() => void workspace.showStatus("OFFER")} />
      </div>

      <div className="home-grid">
        <ActivityCard />
        <section className="card pipeline-card">
          <header className="card-header">
            <div>
              <h2>Pipeline</h2>
              <p>{stats.totalEvents.toLocaleString()} tracked roles by status</p>
            </div>
          </header>
          <PipelineBar counts={stats.statusCounts} total={stats.totalEvents} />
          <ul className="pipeline-legend">
            {APPLICATION_STATUSES.map((status) => (
              <li key={status}>
                <button type="button" onClick={() => void workspace.showStatus(status)} title={`Show ${STATUS_LABELS[status]} applications`}>
                  <span className={`legend-swatch ${statusTone(status)}`} aria-hidden="true" />
                  <span className="legend-label">{STATUS_LABELS[status]}</span>
                  <span className="legend-value">{stats.statusCounts[status].toLocaleString()}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="insight-row">
            <div className="insight">
              <Icon name="phone" size={18} />
              <span><strong>{phoneRate}%</strong> include recruiter contact details</span>
            </div>
            <div className="insight">
              <Icon name="target" size={18} />
              <span><strong>{stats.distinctCompanies.toLocaleString()}</strong> companies · <strong>{stats.distinctTitles.toLocaleString()}</strong> role titles</span>
            </div>
          </div>
        </section>
      </div>

      <LeadersCard />
    </div>
  );
}

function Kpi({
  icon,
  tone,
  label,
  value,
  hint,
  onClick,
}: {
  icon: IconName;
  tone: string;
  label: string;
  value: number;
  hint: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className={`kpi-icon tone-bg-${tone}`}><Icon name={icon} size={20} /></span>
      <span className="kpi-text">
        <span className="kpi-label">{label}</span>
        <span className="kpi-value">{value.toLocaleString()}</span>
        <span className="kpi-hint">{hint}</span>
      </span>
      {onClick ? <Icon name="chevronRight" size={16} className="kpi-go" /> : null}
    </>
  );
  return onClick
    ? <button className="card kpi kpi-link" type="button" onClick={onClick}>{content}</button>
    : <div className="card kpi">{content}</div>;
}

function PipelineBar({ counts, total }: { counts: Record<ApplicationStatus, number>; total: number }) {
  if (!total) return <div className="pipeline-bar empty" aria-hidden="true" />;
  return (
    <div className="pipeline-bar" role="img" aria-label="Applications by status">
      {APPLICATION_STATUSES.filter((status) => counts[status] > 0).map((status) => (
        <span
          key={status}
          className={`pipeline-segment ${statusTone(status)}`}
          style={{ flexGrow: counts[status] }}
          title={`${STATUS_LABELS[status]}: ${counts[status]} (${share(counts[status], total)})`}
        />
      ))}
    </div>
  );
}

function ActivityCard() {
  const { stats } = useWorkspace();
  const [range, setRange] = useState<"daily" | "weekly">("daily");
  const [hovered, setHovered] = useState<string | null>(null);
  if (!stats) return null;

  const rows = range === "daily"
    ? stats.dailyActivity.map((row, index, all) => {
      const month = formatDay(row.day, { month: "short" });
      const previousMonth = index > 0 ? formatDay(all[index - 1]!.day, { month: "short" }) : "";
      return {
        key: row.day,
        count: row.count,
        label: formatDay(row.day, { weekday: "long", month: "long", day: "numeric" }),
        tick: formatDay(row.day, { day: "numeric" }),
        sub: month !== previousMonth ? month : "",
      };
    })
    : stats.weeklyActivity.map((row) => ({
      key: row.week,
      count: row.count,
      label: `Week of ${formatDay(row.week, { month: "long", day: "numeric" })}`,
      tick: formatDay(row.week, { month: "short", day: "numeric" }),
      sub: "",
    }));
  const peak = Math.max(1, ...rows.map((row) => row.count));
  const max = axisMax(peak);
  const ticks = Array.from({ length: 5 }, (_, index) => Math.round(max - (max / 4) * index));
  const sum = rows.reduce((total, row) => total + row.count, 0);
  const average = rows.length ? sum / rows.length : 0;
  const focus = rows.find((row) => row.key === hovered) ?? null;

  return (
    <section className="card activity-card">
      <header className="card-header">
        <div>
          <h2>Activity</h2>
          <p>Roles tracked {range === "daily" ? "per day, last 30 days" : "per week, last 12 weeks"}</p>
        </div>
        <div className="segmented" role="group" aria-label="Activity range">
          <button type="button" aria-pressed={range === "daily"} onClick={() => { setRange("daily"); setHovered(null); }}>30 days</button>
          <button type="button" aria-pressed={range === "weekly"} onClick={() => { setRange("weekly"); setHovered(null); }}>12 weeks</button>
        </div>
      </header>
      <div className="activity-stats">
        <div><span>Total</span><strong>{sum.toLocaleString()}</strong></div>
        <div><span>Average</span><strong>{average.toFixed(1)}</strong><small>per {range === "daily" ? "day" : "week"}</small></div>
        <div><span>Best {range === "daily" ? "day" : "week"}</span><strong>{peak === 1 && sum === 0 ? 0 : peak.toLocaleString()}</strong></div>
        <div className="activity-focus" aria-live="polite">
          {focus ? <><span>{focus.label}</span><strong>{focus.count.toLocaleString()} {focus.count === 1 ? "role" : "roles"}</strong></> : null}
        </div>
      </div>
      {sum > 0 ? (
        <div className="chart">
          <div className="chart-axis" aria-hidden="true">
            {ticks.map((tick) => <span key={tick}>{tick.toLocaleString()}</span>)}
          </div>
          <div className="chart-plot">
            <div className="chart-gridlines" aria-hidden="true">{ticks.map((tick) => <span key={tick} />)}</div>
            <div className={`chart-bars ${range}`} role="list" aria-label={`${sum} roles tracked`} onMouseLeave={() => setHovered(null)}>
              {rows.map((row) => (
                <div
                  key={row.key}
                  className={`chart-col${hovered === row.key ? " hot" : ""}`}
                  role="listitem"
                  aria-label={`${row.label}: ${row.count}`}
                  onMouseEnter={() => setHovered(row.key)}
                >
                  <span className="chart-bar-slot">
                    <span className="chart-bar" style={{ height: row.count ? `${(row.count / max) * 100}%` : 0 }} />
                  </span>
                  <span className="chart-tick">{row.tick}<small>{row.sub}</small></span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <EmptyState icon="chart" title="No activity in this period">Roles appear here as the extension tracks them.</EmptyState>
      )}
    </section>
  );
}

function LeadersCard() {
  const { stats } = useWorkspace();
  const [view, setView] = useState<"companies" | "roles">("companies");
  if (!stats) return null;
  const rows = view === "companies"
    ? stats.topCompanies.map((row) => ({ label: row.companyName, count: row.count, last: row.lastActivityAt, statusCounts: row.statusCounts }))
    : stats.topTitles.map((row) => ({ label: row.jobTitle, count: row.count, last: row.lastActivityAt, statusCounts: row.statusCounts }));
  const distinct = view === "companies" ? stats.distinctCompanies : stats.distinctTitles;
  const max = Math.max(1, ...rows.map((row) => row.count));

  return (
    <section className="card leaders-card">
      <header className="card-header">
        <div>
          <h2>Where you're applying</h2>
          <p>{rows.length ? `Top ${rows.length} of ${distinct.toLocaleString()} ${view}` : "Nothing tracked yet"}</p>
        </div>
        <Pivot
          label="Leaderboard"
          value={view}
          onChange={setView}
          items={[{ value: "companies", label: "Companies" }, { value: "roles", label: "Roles" }]}
        />
      </header>
      {rows.length ? (
        <table className="data-table leaders-table">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>{view === "companies" ? "Company" : "Role"}</th>
              <th>Share</th>
              <th>Statuses</th>
              <th className="num">Tracked</th>
              <th>Last activity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.label}>
                <td className="num muted-text">{index + 1}</td>
                <td><strong>{row.label}</strong></td>
                <td>
                  <span className="meter" aria-hidden="true"><span style={{ width: `${(row.count / max) * 100}%` }} /></span>
                  <span className="muted-text meter-label">{share(row.count, stats.totalEvents)}</span>
                </td>
                <td>
                  <span className="chip-row">
                    {APPLICATION_STATUSES.filter((status) => (row.statusCounts[status] ?? 0) > 0).map((status) => (
                      <StatusBadge key={status} status={status} count={row.statusCounts[status]} />
                    ))}
                  </span>
                </td>
                <td className="num"><strong>{row.count.toLocaleString()}</strong></td>
                <td className="muted-text">{row.last ? formatRelativeDate(row.last) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <EmptyState icon="briefcase" title="No data yet" />
      )}
    </section>
  );
}
