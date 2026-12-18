import { PixelIcon } from "@/components/PixelIcon";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { AuthUser } from "@rorex/shared";
import { BrandLogo } from "@/components/BrandLogo";
import { AccessibleModal } from "@/components/AccessibleModal";
import {
  api,
  clearAccessToken,
  getAccessToken,
  login,
  logout,
  setAccessToken,
  type AdminOverview,
  type AdminTokenRecord,
  type AdminUserRecord,
  type ApiError,
} from "@/lib/api";

type Phase = "loading" | "signin" | "denied" | "ready";
type RoleFilter = "" | "user" | "admin";
type AdminDialog =
  | { kind: "create" | "all-tokens" }
  | { kind: "account" | "tokens" | "sessions" | "delete"; userId: string };

const EMPTY_CREATE = { email: "", displayName: "", password: "", role: "user" as "user" | "admin" };

function formatWhen(value: string | null) {
  if (!value) return "Never";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function countLabel(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function failureMessage(error: unknown) {
  return error instanceof Error ? error.message : "Request failed.";
}

export function AdminPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [tokens, setTokens] = useState<AdminTokenRecord[]>([]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("");
  const [selectedId, setSelectedId] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState("");
  const [dialog, setDialog] = useState<AdminDialog | null>(null);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE);
  const [emailDraft, setEmailDraft] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [roleDraft, setRoleDraft] = useState<"user" | "admin">("user");
  const [passwordDraft, setPasswordDraft] = useState("");
  const [confirmDraft, setConfirmDraft] = useState("");
  const [promptDraft, setPromptDraft] = useState("");
  const [freshSecret, setFreshSecret] = useState("");
  const focusUserId = useRef("");
  const directoryRequest = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!getAccessToken()) {
        if (!cancelled) setPhase("signin");
        return;
      }
      try {
        const result = await api.me();
        if (cancelled) return;
        setCurrentUser(result.user);
        setPhase(result.user.role === "admin" ? "ready" : "denied");
      } catch {
        if (!cancelled) {
          clearAccessToken();
          setPhase("signin");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (phase !== "ready") return;
    const requestId = ++directoryRequest.current;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void api.adminUsers({ q: query, role: roleFilter || undefined })
        .then((result) => {
          if (cancelled || requestId !== directoryRequest.current) return;
          setUsers(result.users);
          setSelectedId((current) => {
            const focus = focusUserId.current;
            if (focus && result.users.some((user) => user.id === focus)) {
              focusUserId.current = "";
              return focus;
            }
            if (current && result.users.some((user) => user.id === current)) return current;
            return "";
          });
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(failureMessage(err));
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [phase, query, roleFilter, refreshKey]);

  useEffect(() => {
    if (phase !== "ready") return;
    let cancelled = false;
    void api.adminOverview()
      .then((result) => {
        if (!cancelled) setOverview(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(failureMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [phase, refreshKey]);

  useEffect(() => {
    if (phase !== "ready" || !selectedId) {
      setTokens([]);
      return;
    }
    let cancelled = false;
    void api.adminTokens(selectedId)
      .then((result) => {
        if (!cancelled) setTokens(result.tokens);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(failureMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [phase, selectedId, refreshKey]);

  const selected = users.find((user) => user.id === selectedId) ?? null;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    const current = selectedRef.current;
    if (!current) return;
    setEmailDraft(current.email);
    setNameDraft(current.displayName ?? "");
    setRoleDraft(current.role);
    setPasswordDraft("");
    setConfirmDraft("");
    setPromptDraft(current.interviewPrompt);
  }, [selected?.id]);

  useEffect(() => {
    if (!dialog || !("userId" in dialog)) return;
    if (!users.some((user) => user.id === dialog.userId)) setDialog(null);
  }, [dialog, users]);

  function openDialog(next: AdminDialog) {
    setError("");
    setFreshSecret("");
    if (next.kind === "account" || next.kind === "tokens" || next.kind === "sessions" || next.kind === "delete") {
      setSelectedId(next.userId);
    }
    setDialog(next);
  }

  function closeDialog() {
    setDialog(null);
    setFreshSecret("");
    setError("");
  }

  async function run(key: string, action: () => Promise<void>) {
    setError("");
    setNotice("");
    setPending(key);
    try {
      await action();
    } catch (err) {
      const status = (err as ApiError).status;
      if (status === 401) {
        clearAccessToken();
        setPhase("signin");
        setError("Sign in again to continue.");
        return;
      }
      if (status === 403) {
        setPhase("denied");
        return;
      }
      setError(failureMessage(err));
    } finally {
      setPending("");
    }
  }

  function refresh() {
    setRefreshKey((value) => value + 1);
  }

  async function onSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending("signin");
    const form = new FormData(event.currentTarget);
    try {
      const result = await login(String(form.get("email") || ""), String(form.get("password") || ""));
      setCurrentUser(result.user);
      setPhase(result.user.role === "admin" ? "ready" : "denied");
    } catch (err) {
      setError(failureMessage(err));
    } finally {
      setPending("");
    }
  }

  async function signOut() {
    setPending("signout");
    await logout().catch(() => clearAccessToken());
    setCurrentUser(null);
    setUsers([]);
    setTokens([]);
    setOverview(null);
    setSelectedId("");
    setNotice("");
    setError("");
    setDialog(null);
    setFreshSecret("");
    setPhase("signin");
    setPending("");
  }

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run("create-user", async () => {
      const result = await api.createAdminUser({
        email: createForm.email.trim(),
        password: createForm.password,
        displayName: createForm.displayName.trim() || undefined,
        role: createForm.role,
      });
      focusUserId.current = result.user.id;
      setSelectedId(result.user.id);
      setQuery("");
      setRoleFilter("");
      setCreateForm(EMPTY_CREATE);
      setDialog(null);
      refresh();
      setNotice(`Created ${result.user.email}.`);
    });
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    if (passwordDraft || confirmDraft) {
      if (passwordDraft.length < 8) {
        setError("Use at least 8 characters for the password.");
        return;
      }
      if (passwordDraft !== confirmDraft) {
        setError("Passwords do not match.");
        return;
      }
    }
    await run("save-account", async () => {
      const result = await api.updateAdminUser(selected.id, {
        email: emailDraft.trim(),
        displayName: nameDraft.trim() || null,
        role: roleDraft,
        interviewPrompt: promptDraft,
        ...(passwordDraft ? { password: passwordDraft } : {}),
      });
      if (result.accessToken) setAccessToken(result.accessToken);
      if (currentUser && result.user.id === currentUser.id) {
        setCurrentUser({
          ...currentUser,
          email: result.user.email,
          displayName: result.user.displayName,
          role: result.user.role,
          interviewPrompt: result.user.interviewPrompt,
        });
        if (result.user.role !== "admin") {
          setDialog(null);
          setPhase("denied");
          return;
        }
      }
      setPasswordDraft("");
      setConfirmDraft("");
      setDialog(null);
      refresh();
      setNotice(passwordDraft
        ? "Account updated. Other sessions were signed out."
        : "Account updated.");
    });
  }

  if (phase === "loading") {
    return (
      <main className="admin-gate">
        <p className="muted">Loading authorization…</p>
      </main>
    );
  }

  if (phase === "signin") {
    return (
      <main className="admin-gate">
        <form className="panel auth-card" onSubmit={(event) => void onSignIn(event)}>
          <BrandLogo size="medium" />
          <div>
            <p className="pill">Administrator</p>
            <h1 style={{ marginTop: 10 }}>Access control</h1>
            <p className="lead">Manage users, passwords, roles, and extension tokens.</p>
          </div>
          <label className="field">
            Email
            <input className="input" name="email" type="email" required autoComplete="username" placeholder="admin@example.com" />
          </label>
          <label className="field">
            Password
            <input className="input" name="password" type="password" required autoComplete="current-password" />
          </label>
          {error ? <p className="error" style={{ marginBottom: 0 }}>{error}</p> : null}
          <button className="button" disabled={pending === "signin"} type="submit">
            {pending === "signin" ? "Signing in…" : "Sign in"}
          </button>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Workspace account? <Link to="/login">Sign in to the dashboard</Link>
          </p>
        </form>
      </main>
    );
  }

  if (phase === "denied" || !currentUser) {
    return (
      <main className="admin-gate">
        <section className="panel auth-card">
          <BrandLogo size="medium" />
          <div>
            <p className="pill">Administrator</p>
            <h1 style={{ marginTop: 10 }}>Admin access required</h1>
            <p className="lead">
              {currentUser
                ? `${currentUser.email} can use the workspace, but this page is only for administrators.`
                : "Sign in with an administrator account."}
            </p>
          </div>
          <div className="admin-actions">
            {currentUser ? (
              <button className="button" type="button" disabled={pending === "signout"} onClick={() => void signOut()}>
                Sign out
              </button>
            ) : null}
            <Link className="button secondary" to="/dashboard">Dashboard</Link>
          </div>
        </section>
      </main>
    );
  }

  const accountDirty = selected != null && (
    emailDraft.trim().toLowerCase() !== selected.email
    || (nameDraft.trim() || null) !== (selected.displayName?.trim() || null)
    || roleDraft !== selected.role
    || promptDraft !== selected.interviewPrompt
    || passwordDraft.length > 0
  );
  const dialogUser = dialog && "userId" in dialog
    ? users.find((user) => user.id === dialog.userId) ?? null
    : null;

  async function createToken(name: string) {
    if (!dialogUser) return;
    await run("create-token", async () => {
      const result = await api.createAdminToken(dialogUser.id, name.trim() || "Chrome Extension");
      setFreshSecret(result.token);
      refresh();
      setNotice("Extension token created. The full token is in the dialog.");
    });
  }

  async function replaceToken(token: AdminTokenRecord) {
    if (!dialogUser) return;
    await run(`replace-${token.id}`, async () => {
      const result = await api.createAdminToken(dialogUser.id, token.name);
      setFreshSecret(result.token);
      refresh();
      setNotice("Full token is ready to copy. The original token still works.");
    });
  }

  return (
    <div className="admin-page">
      <header className="topbar">
        <BrandLogo />
        <span className="spacer" />
        <span className="user-chip">
          <span className="avatar">{(currentUser.displayName || currentUser.email).slice(0, 2)}</span>
          <span className="user-meta">
            <strong>{currentUser.displayName || "Administrator"}</strong>
            <span>{currentUser.email}</span>
          </span>
        </span>
        <Link className="button ghost compact" to="/dashboard">Dashboard</Link>
        <button className="button ghost compact" type="button" disabled={pending === "signout"} onClick={() => void signOut()}>
          Sign out
        </button>
      </header>

      <main className="main admin-main">
        <div className="page-head">
          <div>
            <h1><PixelIcon name="shield" size={40} />Access control</h1>
            <p className="sub">Pick an account, then open the action you need.</p>
          </div>
          <div className="admin-actions">
            <button className="button secondary" type="button" onClick={() => openDialog({ kind: "all-tokens" })}>All tokens</button>
            <button className="button" type="button" onClick={() => openDialog({ kind: "create" })}>New user</button>
          </div>
        </div>
        {notice ? <p className="success">{notice}</p> : null}
        {error && !dialog ? <p className="error">{error}</p> : null}

        <section className="admin-stats">
          <article className="panel admin-stat">
            <span>Users</span>
            <strong>{overview?.users ?? "–"}</strong>
          </article>
          <article className="panel admin-stat">
            <span>Admins</span>
            <strong>{overview?.admins ?? "–"}</strong>
          </article>
          <article className="panel admin-stat">
            <span>Active tokens</span>
            <strong>{overview?.activeTokens ?? "–"}</strong>
            <small>{overview ? `${overview.revokedTokens} revoked` : ""}</small>
          </article>
          <article className="panel admin-stat">
            <span>Live sessions</span>
            <strong>{overview?.activeSessions ?? "–"}</strong>
          </article>
        </section>

        <section className="panel">
          <div className="card-head admin-toolbar">
            <h3>Accounts <span className="faint">{users.length}</span></h3>
            <div className="admin-actions">
              <input
                className="input admin-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name or email"
                aria-label="Search users"
              />
              <div className="segmented-control" role="tablist" aria-label="Filter by role">
                {([
                  ["", "All"],
                  ["admin", "Admins"],
                  ["user", "Users"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value || "all"}
                    type="button"
                    className={roleFilter === value ? "active" : ""}
                    onClick={() => setRoleFilter(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="table admin-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Permission</th>
                  <th>Tokens</th>
                  <th>Sessions</th>
                  <th>Last token use</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <span className="cell-main">{user.displayName || user.email}</span>
                      <span className="admin-email">{user.email}</span>
                    </td>
                    <td>
                      {user.isPlatformAdmin ? <span className="badge amber">platform</span> : null}
                      {user.role === "admin" ? <span className="badge green">admin</span> : <span className="badge gray">user</span>}
                    </td>
                    <td><span className="mobile-label">Tokens </span>{user.activeTokenCount}</td>
                    <td><span className="mobile-label">Sessions </span>{user.activeSessionCount}</td>
                    <td><span className="mobile-label">Last token use </span>{formatWhen(user.lastTokenUsedAt)}</td>
                    <td>
                      <div className="admin-actions">
                        <button className="button ghost compact" type="button" onClick={() => openDialog({ kind: "account", userId: user.id })}>Edit</button>
                        <button className="button ghost compact" type="button" onClick={() => openDialog({ kind: "tokens", userId: user.id })}>Tokens</button>
                        <button className="button ghost compact" type="button" onClick={() => openDialog({ kind: "sessions", userId: user.id })}>Sessions</button>
                        {!user.isPlatformAdmin && user.id !== currentUser.id ? (
                          <button className="button danger compact" type="button" onClick={() => openDialog({ kind: "delete", userId: user.id })}>Delete</button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!users.length ? <p className="empty">No accounts match.</p> : null}
          </div>
        </section>

        {dialog?.kind === "all-tokens" ? (
          <AccessibleModal title="All tokens" onClose={closeDialog} className="admin-token-modal">
            <AllTokensDialog />
          </AccessibleModal>
        ) : null}

        {dialog?.kind === "create" ? (
          <AccessibleModal title="New user" onClose={closeDialog}>
            <form className="admin-modal-body" onSubmit={(event) => void createUser(event)}>
              {error ? <p className="error">{error}</p> : null}
              <label className="field">
                Email
                <input className="input" type="email" required autoFocus autoComplete="off" value={createForm.email} onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })} />
              </label>
              <label className="field">
                Display name
                <input className="input" autoComplete="off" value={createForm.displayName} onChange={(event) => setCreateForm({ ...createForm, displayName: event.target.value })} />
              </label>
              <label className="field">
                Password
                <input className="input" type="text" required minLength={8} autoComplete="new-password" value={createForm.password} onChange={(event) => setCreateForm({ ...createForm, password: event.target.value })} />
              </label>
              <label className="field">
                Permission
                <select className="select" value={createForm.role} onChange={(event) => setCreateForm({ ...createForm, role: event.target.value as "user" | "admin" })}>
                  <option value="user">User — dashboard and extension</option>
                  <option value="admin">Admin — can open this page</option>
                </select>
              </label>
              <div className="modal-actions">
                <button className="button secondary" type="button" onClick={() => setCreateForm({ ...createForm, password: generatePassword() })}>Generate password</button>
                {createForm.password ? <CopyButton value={createForm.password} label="Copy password" /> : null}
                <button className="button" type="submit" disabled={pending === "create-user"}>{pending === "create-user" ? "Creating…" : "Create user"}</button>
              </div>
            </form>
          </AccessibleModal>
        ) : null}

        {dialog?.kind === "account" && dialogUser ? (
          <AccessibleModal title={`Edit account · ${dialogUser.email}`} onClose={closeDialog} className="admin-token-modal">
            <form className="admin-modal-body" onSubmit={(event) => void saveAccount(event)}>
              {error ? <p className="error">{error}</p> : null}
              <p className="muted">Change this account’s email, name, permission, password, and interview prompt together. Email, permission, and password changes sign out the account’s other sessions.</p>
              <label className="field">
                Email
                <input className="input" type="email" required autoFocus autoComplete="off" disabled={dialogUser.isPlatformAdmin} value={emailDraft} onChange={(event) => setEmailDraft(event.target.value)} />
              </label>
              <label className="field">
                Display name
                <input className="input" autoComplete="off" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} />
              </label>
              <label className="field">
                Permission
                <select className="select" disabled={dialogUser.isPlatformAdmin} value={roleDraft} onChange={(event) => setRoleDraft(event.target.value as "user" | "admin")}>
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              {dialogUser.isPlatformAdmin ? <p className="faint">The platform admin email and admin permission stay fixed. The password and interview prompt can still be changed.</p> : null}
              <label className="field">
                New password
                <input className="input" type="text" autoComplete="new-password" placeholder="Leave blank to keep the current password" value={passwordDraft} onChange={(event) => setPasswordDraft(event.target.value)} />
              </label>
              <label className="field">
                Confirm password
                <input className="input" type="text" autoComplete="new-password" value={confirmDraft} onChange={(event) => setConfirmDraft(event.target.value)} />
              </label>
              <div className="admin-actions">
                <button className="button secondary compact" type="button" onClick={() => {
                  const password = generatePassword();
                  setPasswordDraft(password);
                  setConfirmDraft(password);
                }}>Generate password</button>
                {passwordDraft ? <CopyButton value={passwordDraft} label="Copy password" /> : null}
              </div>
              <label className="field">
                Interview prompt
                <textarea className="textarea" rows={8} value={promptDraft} placeholder="Instructions appended when this account copies a job description and resume." onChange={(event) => setPromptDraft(event.target.value)} />
              </label>
              <div className="modal-actions">
                <button className="button ghost" type="button" onClick={closeDialog}>Cancel</button>
                <button className="button" type="submit" disabled={!accountDirty || pending === "save-account"}>{pending === "save-account" ? "Saving…" : "Save all changes"}</button>
              </div>
            </form>
          </AccessibleModal>
        ) : null}

        {dialog?.kind === "sessions" && dialogUser ? (
          <AccessibleModal title={`Sessions · ${dialogUser.email}`} onClose={closeDialog}>
            <div className="admin-modal-body">
              {error ? <p className="error">{error}</p> : null}
              <p className="muted">
                {countLabel(dialogUser.activeSessionCount, "refresh session")} can still mint access tokens.
                {dialogUser.id === currentUser.id ? " This browser stays signed in." : " Revoking them forces a fresh sign-in."}
              </p>
              <div className="modal-actions">
                <button className="button ghost" type="button" onClick={closeDialog}>Close</button>
                <button
                  className="button"
                  type="button"
                  disabled={pending === "revoke-sessions" || dialogUser.activeSessionCount === 0}
                  onClick={() => void run("revoke-sessions", async () => {
                    const result = await api.revokeAdminUserSessions(dialogUser.id);
                    setDialog(null);
                    refresh();
                    setNotice(`${countLabel(result.sessionsRevoked, "session")} signed out.`);
                  })}
                >
                  {pending === "revoke-sessions" ? "Signing out…" : "Sign out sessions"}
                </button>
              </div>
            </div>
          </AccessibleModal>
        ) : null}

        {dialog?.kind === "tokens" && dialogUser ? (
          <AccessibleModal title={`Tokens · ${dialogUser.email}`} onClose={closeDialog} className="admin-token-modal">
            <TokensDialog
              tokens={tokens}
              freshSecret={freshSecret}
              pending={pending}
              error={error}
              onCreate={(name) => void createToken(name)}
              onReplace={(token) => void replaceToken(token)}
              onRename={(token, name) => void run(`rename-${token.id}`, async () => {
                await api.renameAdminToken(dialogUser.id, token.id, name);
                refresh();
                setNotice("Token renamed.");
              })}
              onRevoke={(token) => void run(`revoke-${token.id}`, async () => {
                await api.revokeAdminToken(dialogUser.id, token.id);
                refresh();
                setNotice("Token revoked.");
              })}
              onRestore={(token) => void run(`restore-${token.id}`, async () => {
                await api.restoreAdminToken(dialogUser.id, token.id);
                refresh();
                setNotice("Token restored.");
              })}
              onRevokeAll={() => void run("revoke-tokens", async () => {
                const result = await api.revokeAllAdminTokens(dialogUser.id);
                refresh();
                setNotice(`${countLabel(result.revoked, "token")} revoked.`);
              })}
            />
          </AccessibleModal>
        ) : null}

        {dialog?.kind === "delete" && dialogUser ? (
          <AccessibleModal title={`Delete ${dialogUser.email}`} onClose={closeDialog}>
            <div className="admin-modal-body">
              {error ? <p className="error">{error}</p> : null}
              <p className="muted">This removes the account, its sessions, extension tokens, and saved resume history.</p>
              <div className="modal-actions">
                <button className="button ghost" type="button" onClick={closeDialog}>Cancel</button>
                <button
                  className="button danger"
                  type="button"
                  disabled={pending === "delete-user"}
                  onClick={() => void run("delete-user", async () => {
                    await api.deleteAdminUser(dialogUser.id);
                    setSelectedId("");
                    setDialog(null);
                    refresh();
                    setNotice(`Deleted ${dialogUser.email}.`);
                  })}
                >
                  {pending === "delete-user" ? "Deleting…" : "Delete user"}
                </button>
              </div>
            </div>
          </AccessibleModal>
        ) : null}
      </main>
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      className="button secondary compact"
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }).catch(() => undefined);
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

function TokensDialog({
  tokens,
  freshSecret,
  pending,
  error,
  onCreate,
  onReplace,
  onRename,
  onRevoke,
  onRestore,
  onRevokeAll,
}: {
  tokens: AdminTokenRecord[];
  freshSecret: string;
  pending: string;
  error: string;
  onCreate: (name: string) => void;
  onReplace: (token: AdminTokenRecord) => void;
  onRename: (token: AdminTokenRecord, name: string) => void;
  onRevoke: (token: AdminTokenRecord) => void;
  onRestore: (token: AdminTokenRecord) => void;
  onRevokeAll: () => void;
}) {
  const [name, setName] = useState("");
  const [showRevoked, setShowRevoked] = useState(true);
  const visible = tokens.filter((token) => showRevoked || !token.revokedAt);
  const activeCount = tokens.filter((token) => !token.revokedAt).length;

  return (
    <div className="admin-modal-body">
      {error ? <p className="error">{error}</p> : null}
      {freshSecret ? (
        <div className="success">
          <strong>Full token</strong>
          <p className="token-secret">{freshSecret}</p>
          <div className="admin-actions" style={{ marginTop: 8 }}>
            <CopyButton value={freshSecret} label="Copy token" />
          </div>
        </div>
      ) : null}
      <div className="admin-actions">
        <input className="input" style={{ maxWidth: 240 }} autoFocus placeholder="Token name" aria-label="New token name" value={name} onChange={(event) => setName(event.target.value)} />
        <button className="button compact" type="button" disabled={pending === "create-token"} onClick={() => { onCreate(name.trim() || "Chrome Extension"); setName(""); }}>
          {pending === "create-token" ? "Creating…" : "Create token"}
        </button>
        <button className="button danger compact" type="button" disabled={pending === "revoke-tokens" || activeCount === 0} onClick={onRevokeAll}>Revoke all</button>
        <button className="button ghost compact" type="button" onClick={() => setShowRevoked((value) => !value)}>{showRevoked ? "Hide revoked" : "Show revoked"}</button>
      </div>
      <div className="token-dialog-list">
        {visible.map((token) => (
          <TokenSecretRow
            key={token.id}
            token={token}
            pending={pending}
            onReplace={() => onReplace(token)}
            onRename={(nextName) => onRename(token, nextName)}
            onRevoke={() => onRevoke(token)}
            onRestore={() => onRestore(token)}
          />
        ))}
        {!visible.length ? <p className="empty">No extension tokens.</p> : null}
      </div>
    </div>
  );
}

function AllTokensDialog() {
  const [tokens, setTokens] = useState<AdminTokenRecord[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState("");
  const [issued, setIssued] = useState("");

  async function load() {
    const result = await api.adminAllTokens();
    setTokens(result.tokens);
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load tokens."));
  }, []);

  const visible = tokens.filter((token) => {
    const haystack = `${token.userEmail ?? ""} ${token.userName ?? ""} ${token.name}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  async function getToken(token: AdminTokenRecord) {
    setError("");
    setPendingId(token.id);
    try {
      const result = await api.createAdminToken(token.userId, token.name);
      setIssued(result.token);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not get the token.");
    } finally {
      setPendingId("");
    }
  }

  return (
    <div className="admin-modal-body">
      {error ? <p className="error">{error}</p> : null}
      {issued ? (
        <div className="success">
          <strong>Full token</strong>
          <p className="token-secret">{issued}</p>
          <div className="admin-actions" style={{ marginTop: 8 }}>
            <CopyButton value={issued} label="Copy token" />
          </div>
        </div>
      ) : null}
      <input className="input" value={query} placeholder="Search account or token name" aria-label="Search tokens" onChange={(event) => setQuery(event.target.value)} />
      <div className="token-dialog-list">
        {visible.map((token) => (
          <article className="token-card" key={token.id}>
            <div>
              <span className="cell-main">{token.userName || token.userEmail}</span>
              <span className="admin-email">{token.userEmail} · {token.name}</span>
            </div>
            {token.revokedAt ? <span className="badge red">revoked</span> : <span className="badge green">active</span>}
            {token.secret ? (
              <label className="field">
                Full token
                <input className="input token-secret" readOnly value={token.secret} />
              </label>
            ) : (
              <p className="faint">Secret was not stored. Get token creates a new full token for this account. The original keeps working.</p>
            )}
            <div className="admin-actions">
              {token.secret ? <CopyButton value={token.secret} label="Copy token" /> : (
                <button className="button compact" type="button" disabled={pendingId === token.id} onClick={() => void getToken(token)}>
                  {pendingId === token.id ? "Getting…" : "Get token"}
                </button>
              )}
            </div>
          </article>
        ))}
        {!visible.length ? <p className="empty">No tokens match.</p> : null}
      </div>
    </div>
  );
}

function TokenSecretRow({
  token,
  pending,
  onReplace,
  onRename,
  onRevoke,
  onRestore,
}: {
  token: AdminTokenRecord;
  pending: string;
  onReplace: () => void;
  onRename: (name: string) => void;
  onRevoke: () => void;
  onRestore: () => void;
}) {
  const [name, setName] = useState(token.name);
  useEffect(() => setName(token.name), [token.name]);
  const busy = pending.endsWith(token.id) || pending === "revoke-tokens" || pending === "create-token";

  return (
    <article className="token-card">
      <div className="admin-actions">
        <input className="input" value={name} aria-label="Token name" onChange={(event) => setName(event.target.value)} />
        {token.revokedAt ? <span className="badge red">revoked</span> : <span className="badge green">active</span>}
      </div>
      {token.secret ? (
        <label className="field">
          Full token
          <input className="input token-secret" readOnly value={token.secret} />
        </label>
      ) : (
        <p className="faint">This token’s secret was not stored. Get token gives you a new full token for this account. The original token keeps working.</p>
      )}
      <p className="faint">Created {formatWhen(token.createdAt)} · last used {formatWhen(token.lastUsedAt)}</p>
      <div className="admin-actions">
        {token.secret ? <CopyButton value={token.secret} label="Copy token" /> : (
          <button className="button compact" type="button" disabled={busy} onClick={onReplace}>
            {pending === `replace-${token.id}` ? "Getting…" : "Get token"}
          </button>
        )}
        <button className="button ghost compact" type="button" disabled={busy || !name.trim() || name.trim() === token.name} onClick={() => onRename(name.trim())}>Rename</button>
        {token.revokedAt ? (
          <button className="button secondary compact" type="button" disabled={busy} onClick={onRestore}>Restore</button>
        ) : (
          <button className="button danger compact" type="button" disabled={busy} onClick={onRevoke}>Revoke</button>
        )}
      </div>
    </article>
  );
}
