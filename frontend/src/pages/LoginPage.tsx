import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { login } from "@/lib/api";
import { AuthHero } from "@/components/AuthHero";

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
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-layout">
      <AuthHero />
      <div className="auth-side">
        <form className="panel auth-card" onSubmit={onSubmit}>
          <div>
            <p className="pill">Welcome back</p>
            <h1 style={{ marginTop: 10 }}>Sign in to Rorex</h1>
            <p className="lead">Review tailored resume activity from your dashboard account.</p>
          </div>
          <label className="field">
            Email
            <input className="input" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
          </label>
          <label className="field">
            Password
            <input className="input" name="password" type="password" required autoComplete="current-password" placeholder="••••••••" />
          </label>
          {error ? <p className="error" style={{ marginBottom: 0 }}>{error}</p> : null}
          <button className="button" disabled={loading} type="submit">
            {loading ? "Signing in..." : "Sign in"}
          </button>
          <p className="muted" style={{ fontSize: 12.5 }}>
            New here? <Link to="/register">Create an account</Link>
            {" · "}
            <Link to="/admin">Administrator</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
