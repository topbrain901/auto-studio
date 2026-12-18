import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { register } from "@/lib/api";
import { AuthHero } from "@/components/AuthHero";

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
    <div className="auth-layout">
      <AuthHero />
      <div className="auth-side">
        <form className="panel auth-card" onSubmit={onSubmit}>
          <div>
            <p className="pill">New adventure</p>
            <h1 style={{ marginTop: 10 }}>Create your Paul account</h1>
            <p className="lead">Save your first resume and start tracking applications.</p>
          </div>
          <label className="field">
            Display name
            <input className="input" name="displayName" autoComplete="name" placeholder="Optional" />
          </label>
          <label className="field">
            Email
            <input className="input" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
          </label>
          <label className="field">
            Password
            <input className="input" name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" />
          </label>
          {error ? <p className="error" style={{ marginBottom: 0 }}>{error}</p> : null}
          <button className="button" disabled={loading} type="submit">
            {loading ? "Creating..." : "Create account"}
          </button>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
