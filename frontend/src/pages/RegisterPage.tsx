import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { register } from "@/lib/api";
import { MessageBar } from "@/ui/common";
import { AuthCard } from "./AuthLayout";

export function RegisterPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    try {
      await register(String(form.get("email")), String(form.get("password")), String(form.get("displayName") || ""));
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Start keeping every resume, application and interview in one place."
      footer={<>Already have an account? <Link to="/login">Sign in</Link></>}
    >
      <form className="auth-form" onSubmit={(event) => void onSubmit(event)}>
        <label className="field">
          <span className="field-label">Name <span className="muted-text">(optional)</span></span>
          <input className="input input-lg" name="displayName" autoComplete="name" autoFocus />
        </label>
        <label className="field">
          <span className="field-label">Email</span>
          <input className="input input-lg" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input className="input input-lg" name="password" type="password" required minLength={8} autoComplete="new-password" />
          <span className="field-hint">At least 8 characters.</span>
        </label>
        {error ? <MessageBar tone="error">{error}</MessageBar> : null}
        <button className="btn btn-primary btn-lg btn-block" disabled={loading} type="submit">
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthCard>
  );
}
