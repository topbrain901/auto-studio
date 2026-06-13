import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";

const FEATURES: Array<[string, string]> = [
  ["Full capture", "Job description, company, title, recruiter phone, filename, and keywords stored on every download."],
  ["DOCX storage", "The generated resume file itself is kept, so any version can be re-downloaded later."],
  ["Built for volume", "Dense table views, advanced filters, saved searches, and pagination that scale with your data."],
];

export function HomePage() {
  return (
    <div className="auth-layout" style={{ gridTemplateColumns: "1fr" }}>
      <div className="auth-side" style={{ flexDirection: "column", gap: 28, padding: "56px 24px" }}>
        <div style={{ maxWidth: 720, textAlign: "center" }}>
          <BrandLogo size="large" withTagline />
          <h1 style={{ marginTop: 22, fontSize: 38, lineHeight: 1.15, color: "var(--text-strong)", fontWeight: 800 }}>
            Track every tailored resume from your browser.
          </h1>
          <p className="muted" style={{ marginTop: 14, fontSize: 15, lineHeight: 1.6 }}>
            Rorex records everything the Chrome extension generates — searchable, filterable, and ready to scale as your
            job-application history grows.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 24 }}>
            <Link className="button" to="/register">
              Create account
            </Link>
            <Link className="button secondary" to="/login">
              Sign in
            </Link>
          </div>
        </div>
        <div className="two-col" style={{ maxWidth: 980, width: "100%" }}>
          {FEATURES.map(([title, body]) => (
            <section className="panel" key={title}>
              <div className="card-head">
                <h3>{title}</h3>
              </div>
              <div className="card-body">
                <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>{body}</p>
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
