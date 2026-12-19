import type { AuthUser } from "@rorex/shared";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "@/app/AppShell";
import { AuthCard } from "@/pages/AuthLayout";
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
import { formatDateTime } from "@/lib/format";
import { Avatar, CopyButton, EmptyState, MessageBar, PageHeader, Spinner } from "@/ui/common";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { Menu } from "@/ui/Popover";

type Phase = "loading" | "signin" | "denied" | "ready";
type RoleFilter = "" | "user" | "admin";
type AdminDialog =
  | { kind: "create" | "all-tokens" }
  | { kind: "account" | "tokens" | "sessions" | "delete"; userId: string };

const EMPTY_CREATE = { email: "", displayName: "", password: "", role: "user" as "user" | "admin" };

function when(value: string | null) {
  return value ? formatDateTime(value) : "Never";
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
  const [loadingUsers, setLoadingUsers] = useState(true);
  const focusUserId = useRef("");
  const directoryRequest = useRef(0);
  const createFormId = useId();
  const accountFormId = useId();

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
        })
        .finally(() => {
          if (!cancelled) setLoadingUsers(false);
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
      .then((result) => { if (!cancelled) setOverview(result); })
      .catch((err: unknown) => { if (!cancelled) setError(failureMessage(err)); });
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
      .then((result) => { if (!cancelled) setTokens(result.tokens); })
      .catch((err: unknown) => { if (!cancelled) setError(failureMessage(err)); });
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

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function openDialog(next: AdminDialog) {
    setError("");
    setFreshSecret("");
    if ("userId" in next) setSelectedId(next.userId);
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
      const changedPassword = Boolean(passwordDraft);
      setPasswordDraft("");
      setConfirmDraft("");
      setDialog(null);
      refresh();
      setNotice(changedPassword ? "Account updated. Other sessions were signed out." : "Account updated.");
    });
  }

  if (phase === "loading") {
    return <div className="boot-screen"><Spinner size="large" label="Checking access…" /></div>;
  }

  if (phase === "signin") {
    return (
      <AuthCard
        title="Access control"
        subtitle="Sign in with an administrator account to manage users, roles and extension tokens."
        footer={<>Workspace account? <Link to="/login">Sign in to Paul</Link></>}
      >
        <form className="auth-form" onSubmit={(event) => void onSignIn(event)}>
          <label className="field">
            <span className="field-label">Email</span>
            <input className="input input-lg" name="email" type="email" required autoComplete="username" placeholder="admin@example.com" />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input className="input input-lg" name="password" type="password" required autoComplete="current-password" />
          </label>
          {error ? <MessageBar tone="error">{error}</MessageBar> : null}
          <button className="btn btn-primary btn-lg btn-block" disabled={pending === "signin"} type="submit">
            {pending === "signin" ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </AuthCard>
    );
  }

  if (phase === "denied" || !currentUser) {
    return (
      <AuthCard
        title="Administrator access required"
        subtitle={currentUser
          ? `${currentUser.email} can use the workspace, but this area is only for administrators.`
          : "Sign in with an administrator account."}
      >
        <div className="auth-actions">
          <Link className="btn btn-primary btn-lg" to="/dashboard">Open workspace</Link>
          {currentUser ? (
            <button className="btn btn-lg" type="button" disabled={pending === "signout"} onClick={() => void signOut()}>Sign out</button>
          ) : null}
        </div>
      </AuthCard>
    );
  }

  const accountDirty = selected != null && (
    emailDraft.trim().toLowerCase() !== selected.email
    || (nameDraft.trim() || null) !== (selected.displayName?.trim() || null)
    || roleDraft !== selected.role
    || promptDraft !== selected.interviewPrompt
    || passwordDraft.length > 0
  );
  const dialogUser = dialog && "userId" in dialog ? users.find((user) => user.id === dialog.userId) ?? null : null;

  async function createToken(name: string) {
    if (!dialogUser) return;
    await run("create-token", async () => {
      const result = await api.createAdminToken(dialogUser.id, name.trim() || "Chrome Extension");
      setFreshSecret(result.token);
      refresh();
      setNotice("Extension token created.");
    });
  }

  async function replaceToken(token: AdminTokenRecord) {
    if (!dialogUser) return;
    await run(`replace-${token.id}`, async () => {
      const result = await api.createAdminToken(dialogUser.id, token.name);
      setFreshSecret(result.token);
      refresh();
      setNotice("A full token is ready to copy. The original token still works.");
    });
  }

  const accountName = currentUser.displayName || currentUser.email.split("@")[0] || "Administrator";

  return (
    <AppShell
      user={{ name: accountName, email: currentUser.email, role: currentUser.role }}
      isAdmin
      onSignOut={() => void signOut()}
    >
      <div className="page">
        <PageHeader
          title="Access control"
          icon="shield"
          description="Manage who can use Paul, their permissions, sessions and extension tokens."
          actions={
            <>
              <button className="btn" type="button" onClick={() => openDialog({ kind: "all-tokens" })}>
                <Icon name="key" size={18} /> All tokens
              </button>
              <button className="btn btn-primary" type="button" onClick={() => openDialog({ kind: "create" })}>
                <Icon name="add" size={18} /> New user
              </button>
            </>
          }
        />
        {notice ? <MessageBar tone="success" onDismiss={() => setNotice("")}>{notice}</MessageBar> : null}
        {error && !dialog ? <MessageBar tone="error" onDismiss={() => setError("")}>{error}</MessageBar> : null}

        <div className="kpi-grid">
          <StatCard icon="people" tone="blue" label="Users" value={overview?.users} />
          <StatCard icon="shield" tone="purple" label="Administrators" value={overview?.admins} />
          <StatCard icon="key" tone="teal" label="Active tokens" value={overview?.activeTokens} hint={overview ? `${overview.revokedTokens} revoked` : undefined} />
          <StatCard icon="globe" tone="green" label="Live sessions" value={overview?.activeSessions} />
        </div>

        <section className="card">
          <div className="command-bar in-card" role="toolbar" aria-label="Account filters">
            <h2 className="card-title">Accounts <span className="count-pill">{users.length}</span></h2>
            <span className="command-spacer" />
            <label className="search-box">
              <Icon name="search" size={16} />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or email" aria-label="Search users" />
            </label>
            <div className="segmented" role="group" aria-label="Filter by role">
              {([["", "All"], ["admin", "Admins"], ["user", "Members"]] as const).map(([value, label]) => (
                <button key={value || "all"} type="button" aria-pressed={roleFilter === value} onClick={() => setRoleFilter(value)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table admin-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Permission</th>
                  <th className="num">Tokens</th>
                  <th className="num">Sessions</th>
                  <th>Last token use</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className={user.id === selectedId ? "selected" : undefined}>
                    <td>
                      <span className="persona-cell">
                        <Avatar name={user.displayName || user.email} size={32} />
                        <span>
                          <strong>{user.displayName || user.email}{user.id === currentUser.id ? " (you)" : ""}</strong>
                          <small>{user.email}</small>
                        </span>
                      </span>
                    </td>
                    <td>
                      <span className="chip-row">
                        {user.role === "admin" ? <span className="tag tag-brand">Administrator</span> : <span className="tag">Member</span>}
                        {user.isPlatformAdmin ? <span className="tag tag-warning">Platform</span> : null}
                      </span>
                    </td>
                    <td className="num" data-label="Tokens">{user.activeTokenCount}</td>
                    <td className="num" data-label="Sessions">{user.activeSessionCount}</td>
                    <td data-label="Last token use">{when(user.lastTokenUsedAt)}</td>
                    <td className="cell-actions">
                      <button className="btn btn-subtle btn-sm" type="button" onClick={() => openDialog({ kind: "account", userId: user.id })}>
                        <Icon name="edit" size={16} /> Edit
                      </button>
                      <Menu
                        align="end"
                        label={`Actions for ${user.email}`}
                        items={[
                          { label: "Extension tokens", icon: "key", onSelect: () => openDialog({ kind: "tokens", userId: user.id }) },
                          { label: "Sessions", icon: "globe", onSelect: () => openDialog({ kind: "sessions", userId: user.id }) },
                          ...(!user.isPlatformAdmin && user.id !== currentUser.id
                            ? [{ divider: true } as const, { label: "Delete user", icon: "delete" as const, danger: true, onSelect: () => openDialog({ kind: "delete", userId: user.id }) }]
                            : []),
                        ]}
                        trigger={(props) => (
                          <button {...props} className="btn btn-subtle btn-icon btn-sm" type="button" aria-label={`More actions for ${user.email}`}>
                            <Icon name="more" size={16} />
                          </button>
                        )}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {loadingUsers ? <div className="pane-center"><Spinner label="Loading accounts…" /></div> : null}
            {!loadingUsers && !users.length ? <EmptyState icon="people" title="No accounts match">Try a different search or role filter.</EmptyState> : null}
          </div>
        </section>
      </div>

      {dialog?.kind === "all-tokens" ? (
        <Dialog title="All extension tokens" subtitle="Every token across all accounts." size="large" onClose={closeDialog}>
          <AllTokens />
        </Dialog>
      ) : null}

      {dialog?.kind === "create" ? (
        <Dialog
          title="New user"
          subtitle="The person can sign in right away with this email and password."
          onClose={closeDialog}
          footer={
            <>
              <button className="btn" type="button" onClick={closeDialog}>Cancel</button>
              <button className="btn btn-primary" type="submit" form={createFormId} disabled={pending === "create-user"}>
                {pending === "create-user" ? "Creating…" : "Create user"}
              </button>
            </>
          }
        >
          <form id={createFormId} className="stack" onSubmit={(event) => void createUser(event)}>
            {error ? <MessageBar tone="error">{error}</MessageBar> : null}
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Email <span className="required">*</span></span>
                <input className="input" type="email" required autoFocus autoComplete="off" value={createForm.email} onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })} />
              </label>
              <label className="field">
                <span className="field-label">Display name</span>
                <input className="input" autoComplete="off" value={createForm.displayName} onChange={(event) => setCreateForm({ ...createForm, displayName: event.target.value })} />
              </label>
              <label className="field span-2">
                <span className="field-label">Password <span className="required">*</span></span>
                <span className="input-with-action">
                  <input className="input mono" type="text" required minLength={8} autoComplete="new-password" value={createForm.password} onChange={(event) => setCreateForm({ ...createForm, password: event.target.value })} />
                  <button className="btn btn-sm" type="button" onClick={() => setCreateForm({ ...createForm, password: generatePassword() })}>Generate</button>
                  {createForm.password ? <CopyButton value={createForm.password} title="Copy password" /> : null}
                </span>
              </label>
              <label className="field span-2">
                <span className="field-label">Permission</span>
                <select className="select" value={createForm.role} onChange={(event) => setCreateForm({ ...createForm, role: event.target.value as "user" | "admin" })}>
                  <option value="user">Member — workspace and extension</option>
                  <option value="admin">Administrator — can also open Access control</option>
                </select>
              </label>
            </div>
          </form>
        </Dialog>
      ) : null}

      {dialog?.kind === "account" && dialogUser ? (
        <Dialog
          title="Edit account"
          subtitle={dialogUser.email}
          size="large"
          onClose={closeDialog}
          footer={
            <>
              <button className="btn" type="button" onClick={closeDialog}>Cancel</button>
              <button className="btn btn-primary" type="submit" form={accountFormId} disabled={!accountDirty || pending === "save-account"}>
                {pending === "save-account" ? "Saving…" : "Save changes"}
              </button>
            </>
          }
        >
          <form id={accountFormId} className="form-sections" onSubmit={(event) => void saveAccount(event)}>
            {error ? <MessageBar tone="error">{error}</MessageBar> : null}
            <MessageBar tone="info">Changing the email, permission or password signs this account out of its other sessions.</MessageBar>
            <fieldset className="form-section">
              <legend>Profile</legend>
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">Email</span>
                  <input className="input" type="email" required autoComplete="off" disabled={dialogUser.isPlatformAdmin} value={emailDraft} onChange={(event) => setEmailDraft(event.target.value)} />
                </label>
                <label className="field">
                  <span className="field-label">Display name</span>
                  <input className="input" autoComplete="off" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} />
                </label>
                <label className="field">
                  <span className="field-label">Permission</span>
                  <select className="select" disabled={dialogUser.isPlatformAdmin} value={roleDraft} onChange={(event) => setRoleDraft(event.target.value as "user" | "admin")}>
                    <option value="user">Member</option>
                    <option value="admin">Administrator</option>
                  </select>
                </label>
              </div>
              {dialogUser.isPlatformAdmin ? <p className="muted-text">The platform administrator's email and permission are fixed. The password and interview prompt can still change.</p> : null}
            </fieldset>
            <fieldset className="form-section">
              <legend>Password</legend>
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">New password</span>
                  <input className="input mono" type="text" autoComplete="new-password" placeholder="Leave blank to keep the current one" value={passwordDraft} onChange={(event) => setPasswordDraft(event.target.value)} />
                </label>
                <label className="field">
                  <span className="field-label">Confirm password</span>
                  <input className="input mono" type="text" autoComplete="new-password" value={confirmDraft} onChange={(event) => setConfirmDraft(event.target.value)} />
                </label>
              </div>
              <div className="inline-actions">
                <button className="btn btn-sm" type="button" onClick={() => {
                  const password = generatePassword();
                  setPasswordDraft(password);
                  setConfirmDraft(password);
                }}>
                  <Icon name="key" size={16} /> Generate password
                </button>
                {passwordDraft ? <CopyButton value={passwordDraft} label="Copy password" /> : null}
              </div>
            </fieldset>
            <fieldset className="form-section">
              <legend>Interview prompt</legend>
              <textarea className="textarea" rows={7} value={promptDraft} placeholder="Instructions added when this account copies an interview pack." onChange={(event) => setPromptDraft(event.target.value)} />
            </fieldset>
          </form>
        </Dialog>
      ) : null}

      {dialog?.kind === "sessions" && dialogUser ? (
        <Dialog
          title="Sessions"
          subtitle={dialogUser.email}
          size="small"
          onClose={closeDialog}
          footer={
            <>
              <button className="btn" type="button" onClick={closeDialog}>Close</button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={pending === "revoke-sessions" || dialogUser.activeSessionCount === 0}
                onClick={() => void run("revoke-sessions", async () => {
                  const result = await api.revokeAdminUserSessions(dialogUser.id);
                  setDialog(null);
                  refresh();
                  setNotice(`${countLabel(result.sessionsRevoked, "session")} signed out.`);
                })}
              >
                {pending === "revoke-sessions" ? "Signing out…" : "Sign out everywhere"}
              </button>
            </>
          }
        >
          {error ? <MessageBar tone="error">{error}</MessageBar> : null}
          <p>
            <strong>{countLabel(dialogUser.activeSessionCount, "active session")}</strong>.
            {dialogUser.id === currentUser.id ? " This browser stays signed in." : " Signing them out forces a fresh sign-in."}
          </p>
        </Dialog>
      ) : null}

      {dialog?.kind === "tokens" && dialogUser ? (
        <Dialog title="Extension tokens" subtitle={dialogUser.email} size="large" onClose={closeDialog}>
          <TokensPanel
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
        </Dialog>
      ) : null}

      {dialog?.kind === "delete" && dialogUser ? (
        <Dialog
          title="Delete user?"
          size="small"
          onClose={closeDialog}
          footer={
            <>
              <button className="btn" type="button" onClick={closeDialog}>Cancel</button>
              <button
                className="btn btn-danger"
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
            </>
          }
        >
          {error ? <MessageBar tone="error">{error}</MessageBar> : null}
          <div className="confirm-body">
            <span className="confirm-icon danger"><Icon name="warning" /></span>
            <p><strong>{dialogUser.email}</strong> and its sessions, extension tokens and saved resume history will be permanently removed.</p>
          </div>
        </Dialog>
      ) : null}
    </AppShell>
  );
}

function StatCard({ icon, tone, label, value, hint }: { icon: "people" | "shield" | "key" | "globe"; tone: string; label: string; value: number | undefined; hint?: string }) {
  return (
    <div className="card kpi">
      <span className={`kpi-icon tone-bg-${tone}`}><Icon name={icon} size={20} /></span>
      <span className="kpi-text">
        <span className="kpi-label">{label}</span>
        <span className="kpi-value">{value ?? "–"}</span>
        {hint ? <span className="kpi-hint">{hint}</span> : null}
      </span>
    </div>
  );
}

function SecretBox({ value }: { value: string }) {
  return (
    <MessageBar tone="success">
      <strong>Full token</strong> — copy it now.
      <div className="code-field secret">
        <code>{value}</code>
        <CopyButton value={value} label="Copy token" />
      </div>
    </MessageBar>
  );
}

function TokensPanel({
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
    <div className="stack">
      {error ? <MessageBar tone="error">{error}</MessageBar> : null}
      {freshSecret ? <SecretBox value={freshSecret} /> : null}
      <div className="command-bar in-card">
        <input className="input" style={{ maxWidth: 260 }} placeholder="New token name" aria-label="New token name" value={name} onChange={(event) => setName(event.target.value)} />
        <button className="btn btn-primary" type="button" disabled={pending === "create-token"} onClick={() => { onCreate(name.trim() || "Chrome Extension"); setName(""); }}>
          <Icon name="add" size={18} /> {pending === "create-token" ? "Creating…" : "Create token"}
        </button>
        <span className="command-spacer" />
        <label className="switch">
          <input type="checkbox" checked={showRevoked} onChange={(event) => setShowRevoked(event.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
          Show revoked
        </label>
        <button className="btn btn-subtle danger-text" type="button" disabled={pending === "revoke-tokens" || activeCount === 0} onClick={onRevokeAll}>
          Revoke all
        </button>
      </div>
      <div className="token-list">
        {visible.map((token) => (
          <TokenRow
            key={token.id}
            token={token}
            pending={pending}
            onReplace={() => onReplace(token)}
            onRename={(nextName) => onRename(token, nextName)}
            onRevoke={() => onRevoke(token)}
            onRestore={() => onRestore(token)}
          />
        ))}
        {!visible.length ? <EmptyState icon="key" title="No extension tokens" /> : null}
      </div>
    </div>
  );
}

function TokenRow({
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
    <article className={`token-row${token.revokedAt ? " revoked" : ""}`}>
      <div className="token-row-head">
        <input className="input input-quiet" value={name} aria-label="Token name" onChange={(event) => setName(event.target.value)} />
        {name.trim() && name.trim() !== token.name ? (
          <button className="btn btn-sm" type="button" disabled={busy} onClick={() => onRename(name.trim())}>Rename</button>
        ) : null}
        {token.revokedAt ? <span className="tag tag-danger">Revoked</span> : <span className="tag tag-success">Active</span>}
      </div>
      {token.secret ? (
        <div className="code-field">
          <code>{token.secret}</code>
          <CopyButton value={token.secret} label="Copy" />
        </div>
      ) : (
        <p className="muted-text">The secret for this token wasn't stored. “Get token” issues a new full token for this account; the original keeps working.</p>
      )}
      <div className="token-row-foot">
        <span className="muted-text">Created {when(token.createdAt)} · last used {when(token.lastUsedAt)}</span>
        <span className="inline-actions">
          {!token.secret ? (
            <button className="btn btn-sm" type="button" disabled={busy} onClick={onReplace}>
              {pending === `replace-${token.id}` ? "Getting…" : "Get token"}
            </button>
          ) : null}
          {token.revokedAt
            ? <button className="btn btn-sm" type="button" disabled={busy} onClick={onRestore}>Restore</button>
            : <button className="btn btn-subtle btn-sm danger-text" type="button" disabled={busy} onClick={onRevoke}>Revoke</button>}
        </span>
      </div>
    </article>
  );
}

function AllTokens() {
  const [tokens, setTokens] = useState<AdminTokenRecord[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState("");
  const [issued, setIssued] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    const result = await api.adminAllTokens();
    setTokens(result.tokens);
  }

  useEffect(() => {
    void load()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load tokens."))
      .finally(() => setLoading(false));
  }, []);

  const visible = tokens.filter((token) =>
    `${token.userEmail ?? ""} ${token.userName ?? ""} ${token.name}`.toLowerCase().includes(query.trim().toLowerCase()));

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
    <div className="stack">
      {error ? <MessageBar tone="error">{error}</MessageBar> : null}
      {issued ? <SecretBox value={issued} /> : null}
      <label className="search-box">
        <Icon name="search" size={16} />
        <input type="search" value={query} placeholder="Search account or token name" aria-label="Search tokens" onChange={(event) => setQuery(event.target.value)} />
      </label>
      {loading ? <div className="pane-center"><Spinner label="Loading tokens…" /></div> : null}
      <div className="token-list">
        {visible.map((token) => (
          <article className={`token-row${token.revokedAt ? " revoked" : ""}`} key={token.id}>
            <div className="token-row-head">
              <span className="persona-cell">
                <Avatar name={token.userName || token.userEmail || "?"} size={28} />
                <span>
                  <strong>{token.userName || token.userEmail}</strong>
                  <small>{token.userEmail} · {token.name}</small>
                </span>
              </span>
              {token.revokedAt ? <span className="tag tag-danger">Revoked</span> : <span className="tag tag-success">Active</span>}
            </div>
            {token.secret ? (
              <div className="code-field">
                <code>{token.secret}</code>
                <CopyButton value={token.secret} label="Copy" />
              </div>
            ) : (
              <div className="token-row-foot">
                <span className="muted-text">Secret not stored. Get token issues a new one; the original keeps working.</span>
                <button className="btn btn-sm" type="button" disabled={pendingId === token.id} onClick={() => void getToken(token)}>
                  {pendingId === token.id ? "Getting…" : "Get token"}
                </button>
              </div>
            )}
          </article>
        ))}
        {!loading && !visible.length ? <EmptyState icon="key" title="No tokens match" /> : null}
      </div>
    </div>
  );
}
