import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { login } from "@/lib/api";
import { MessageBar } from "@/ui/common";
import { AuthCard } from "./AuthLayout";

export function LoginPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    try {
      await login(String(form.get("email")), String(form.get("password")));
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Use your Paul account to continue to your workspace."
      footer={<>No account? <Link to="/register">Create one</Link> · <Link to="/admin">Administrator sign-in</Link></>}
    >
      <form className="auth-form" onSubmit={(event) => void onSubmit(event)}>
        <label className="field">
          <span className="field-label">Email</span>
          <input className="input input-lg" name="email" type="email" required autoComplete="email" autoFocus placeholder="you@example.com" />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input className="input input-lg" name="password" type="password" required autoComplete="current-password" />
        </label>
        {error ? <MessageBar tone="error">{error}</MessageBar> : null}
        <button className="btn btn-primary btn-lg btn-block" disabled={loading} type="submit">
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthCard>
  );
}
