import { BrandLogo } from "@/components/BrandLogo";

export function AuthHero() {
  return (
    <div className="auth-hero">
      <div>
        <BrandLogo size="medium" withTagline />
        <h2>Every tailored resume, tracked and searchable in one place.</h2>
        <div className="hero-points">
          <p className="hero-point">
            <span className="dot" /> Stores job description, company, title, and recruiter phone for every download.
          </p>
          <p className="hero-point">
            <span className="dot" /> Keeps the generated DOCX so you can re-download any version later.
          </p>
          <p className="hero-point">
            <span className="dot" /> Dense history view with filters, keywords, and saved searches built for scale.
          </p>
        </div>
      </div>
      <p className="faint" style={{ fontSize: 12 }}>
        Synced automatically from the Chrome extension.
      </p>
    </div>
  );
}
