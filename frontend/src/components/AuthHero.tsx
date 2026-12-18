import { BrandLogo } from "@/components/BrandLogo";

export function AuthHero() {
  return (
    <div className="auth-hero">
      <BrandLogo size="medium" />
      <div className="auth-caption">
        <h2>Your next quest awaits.</h2>
        <p>Track resumes, applications and interviews in one place.</p>
      </div>
    </div>
  );
}
