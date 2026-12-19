import { Link } from "react-router-dom";
import { getAccessToken } from "@/lib/api";
import { Logo, ThemeMenu } from "@/ui/common";
import { Icon, type IconName } from "@/ui/Icon";

const FEATURES: Array<{ icon: IconName; title: string; copy: string }> = [
  { icon: "list", title: "Every application, searchable", copy: "Find the exact resume you sent for any role, with the job description, recruiter and notes beside it." },
  { icon: "board", title: "A pipeline you can drag", copy: "Move roles from tailored to offer. Add your own steps when your process needs them." },
  { icon: "calendar", title: "Interviews on one calendar", copy: "Plan screenings and interviews, link them to the role, and sync with Google Calendar." },
  { icon: "plug", title: "Saved from Chrome", copy: "The extension records each resume you download, so your history builds itself." },
  { icon: "download", title: "Export when you need it", copy: "Download a CSV, a list of job links or the companies you've applied to — filtered your way." },
  { icon: "people", title: "Built for teams", copy: "Administrators manage profiles, permissions and extension tokens from one place." },
];

const STEPS = [
  { title: "Connect the extension", copy: "Create a token in Paul and paste it into the Chrome extension." },
  { title: "Apply as usual", copy: "Each tailored resume you download is saved with the job it was for." },
  { title: "Track to the offer", copy: "Update statuses, schedule interviews and copy interview packs in a click." },
];

export function LandingPage() {
  const signedIn = Boolean(getAccessToken());
  return (
    <div className="landing">
      <header className="landing-nav">
        <Logo />
        <nav aria-label="Main">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
        </nav>
        <span className="landing-nav-actions">
          <ThemeMenu />
          {signedIn ? (
            <Link className="btn btn-primary" to="/dashboard">Open workspace</Link>
          ) : (
            <>
              <Link className="btn btn-subtle" to="/login">Sign in</Link>
              <Link className="btn btn-primary" to="/register">Get started</Link>
            </>
          )}
        </span>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero-text">
            <span className="eyebrow">Job application tracker</span>
            <h1>Your job search, organized like real work.</h1>
            <p>
              Paul keeps every tailored resume, application, recruiter and interview in one calm workspace —
              so you always know what you sent, where you stand and what's next.
            </p>
            <div className="landing-cta">
              <Link className="btn btn-primary btn-lg" to={signedIn ? "/dashboard" : "/register"}>
                {signedIn ? "Open workspace" : "Create a free account"} <Icon name="arrowRight" size={18} />
              </Link>
              {!signedIn ? <Link className="btn btn-lg" to="/login">Sign in</Link> : null}
            </div>
            <ul className="landing-points">
              <li><Icon name="check" size={16} /> Light and dark themes</li>
              <li><Icon name="check" size={16} /> Google Calendar sync</li>
              <li><Icon name="check" size={16} /> CSV export</li>
            </ul>
          </div>
          <ProductPreview />
        </section>

        <section className="landing-section" id="features">
          <div className="landing-section-head">
            <h2>Everything for the search, nothing in the way</h2>
            <p>A focused set of tools that fit the way you already apply.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((feature) => (
              <article className="feature-card" key={feature.title}>
                <span className="feature-icon"><Icon name={feature.icon} size={22} /></span>
                <h3>{feature.title}</h3>
                <p>{feature.copy}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section alt" id="how">
          <div className="landing-section-head">
            <h2>Up and running in minutes</h2>
            <p>Three steps from sign-up to a history that keeps itself current.</p>
          </div>
          <ol className="how-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="step-number">{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-band">
          <div>
            <h2>Ready when your next application is.</h2>
            <p>Set up your workspace and connect the extension today.</p>
          </div>
          <Link className="btn btn-lg btn-on-brand" to={signedIn ? "/dashboard" : "/register"}>
            {signedIn ? "Open workspace" : "Get started"} <Icon name="arrowRight" size={18} />
          </Link>
        </section>
      </main>

      <footer className="landing-footer">
        <Logo />
        <span>Job application tracker</span>
        <span className="landing-footer-links">
          <Link to="/login">Sign in</Link>
          <Link to="/register">Create account</Link>
          <Link to="/admin">Administrators</Link>
        </span>
      </footer>
    </div>
  );
}

/* A drawn miniature of the workspace so the page needs no screenshots. */
function ProductPreview() {
  const rows = [
    { company: "Northwind", role: "Senior Frontend Engineer", status: "tone-technical", label: "Technical", when: "10:24 AM", active: true },
    { company: "Contoso", role: "Product Engineer", status: "tone-applied", label: "Applied", when: "Yesterday" },
    { company: "Fabrikam", role: "Full Stack Developer", status: "tone-hr-call", label: "HR call", when: "Mon" },
    { company: "Litware", role: "Platform Engineer", status: "tone-offer", label: "Offer", when: "Jun 12" },
  ];
  return (
    <div className="preview" aria-hidden="true">
      <div className="preview-header">
        <span className="preview-dots"><i /><i /><i /></span>
        <span className="preview-search" />
      </div>
      <div className="preview-body">
        <div className="preview-nav">
          {["home", "list", "board", "calendar"].map((icon, index) => (
            <span key={icon} className={index === 1 ? "active" : ""}><Icon name={icon as IconName} size={16} /></span>
          ))}
        </div>
        <div className="preview-list">
          {rows.map((row) => (
            <div key={row.company} className={`preview-row${row.active ? " active" : ""}`}>
              <span className="preview-mark">{row.company[0]}</span>
              <span className="preview-row-text">
                <strong>{row.company}<small>{row.when}</small></strong>
                <span>{row.role}</span>
                <span className={`status-badge ${row.status}`}><span className="status-dot" />{row.label}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="preview-pane">
          <strong>Northwind</strong>
          <span className="preview-muted">Senior Frontend Engineer</span>
          <span className="preview-tabs"><i className="on" /><i /><i /><i /></span>
          <span className="preview-line w80" />
          <span className="preview-line w60" />
          <span className="preview-line w90" />
          <span className="preview-card">
            <span className="preview-line w40" />
            <span className="preview-line w70" />
          </span>
          <span className="preview-event"><Icon name="clock" size={14} /> Thu 2:00 PM · Technical interview</span>
        </div>
      </div>
    </div>
  );
}
