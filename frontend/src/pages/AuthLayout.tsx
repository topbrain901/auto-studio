import type { ReactNode } from "react";
import { Logo, ThemeMenu } from "@/ui/common";

/** Centered sign-in card used by login, register and the admin gate. */
export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="auth-page">
      <div className="auth-backdrop" aria-hidden="true">
        <span className="auth-shape one" />
        <span className="auth-shape two" />
        <span className="auth-shape three" />
      </div>
      <div className="auth-corner"><ThemeMenu /></div>
      <main className="auth-card">
        <Logo />
        <h1>{title}</h1>
        {subtitle ? <p className="auth-subtitle">{subtitle}</p> : null}
        {children}
        {footer ? <p className="auth-footer">{footer}</p> : null}
      </main>
      <p className="auth-legal">Paul · Job application tracker</p>
    </div>
  );
}
