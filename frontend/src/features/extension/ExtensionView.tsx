import { type FormEvent, useEffect, useState } from "react";
import { useWorkspace } from "@/app/workspaceState";
import { API_URL } from "@/lib/api";
import { formatDateTime, profileLabel } from "@/lib/format";
import { CopyButton, EmptyState, MessageBar, PageHeader } from "@/ui/common";
import { ConfirmDialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";

export function ExtensionView() {
  const workspace = useWorkspace();
  const profiles = workspace.managedProfiles;
  const profileKey = profiles.map((profile) => profile.id).join(",");
  const [profileId, setProfileId] = useState(profiles[0]?.id || "");
  const [name, setName] = useState("Chrome Extension");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    setProfileId((current) => profiles.some((profile) => profile.id === current) ? current : (profiles[0]?.id || ""));
    // Follow the selected profiles without resetting a valid choice on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      await workspace.createExtensionToken(name.trim() || "Chrome Extension", profileId);
      setName("Chrome Extension");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the token.");
    } finally {
      setCreating(false);
    }
  }

  const tokenToRevoke = workspace.tokens.find((token) => token.id === revoking);
  const activeCount = workspace.tokens.filter((token) => !token.revokedAt).length;

  return (
    <div className="page">
      <PageHeader
        title="Chrome extension"
        icon="plug"
        description="Connect the Paul extension so resumes you download are saved here automatically."
      />

      <ol className="steps">
        <li className="card step">
          <span className="step-number">1</span>
          <div>
            <h2>Install the extension</h2>
            <p>Load the Paul extension in Chrome and open its settings page.</p>
          </div>
        </li>
        <li className="card step">
          <span className="step-number">2</span>
          <div className="step-grow">
            <h2>Enter the server address</h2>
            <p>Paste this API URL into the extension settings.</p>
            <div className="code-field">
              <code>{API_URL}</code>
              <CopyButton value={API_URL} label="Copy" />
            </div>
          </div>
        </li>
        <li className="card step">
          <span className="step-number">3</span>
          <div className="step-grow">
            <h2>Create an access token</h2>
            <p>
              Tokens are shown once. Copy it into the extension right away.
              {profiles.length === 1 ? <> Tokens belong to <strong>{profileLabel(profiles[0]!)}</strong>.</> : null}
            </p>
            <form className="token-form" onSubmit={(event) => void create(event)}>
              {profiles.length > 1 ? (
                <label className="field">
                  <span className="field-label">Profile</span>
                  <select className="select" value={profileId} onChange={(change) => setProfileId(change.target.value)}>
                    {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profileLabel(profile)}</option>)}
                  </select>
                </label>
              ) : null}
              <label className="field">
                <span className="field-label">Token name</span>
                <input className="input" value={name} onChange={(change) => setName(change.target.value)} />
              </label>
              <button className="btn btn-primary" type="submit" disabled={creating}>
                <Icon name="key" size={18} /> {creating ? "Creating…" : "Create token"}
              </button>
            </form>
            {error ? <MessageBar tone="error">{error}</MessageBar> : null}
            {workspace.newExtensionToken ? (
              <MessageBar tone="success">
                <strong>Your new token</strong> — copy it now; it won't be shown again.
                <div className="code-field secret">
                  <code>{workspace.newExtensionToken}</code>
                  <CopyButton value={workspace.newExtensionToken} label="Copy token" />
                </div>
              </MessageBar>
            ) : null}
          </div>
        </li>
      </ol>

      <section className="card">
        <header className="card-header">
          <div>
            <h2>Access tokens</h2>
            <p>{activeCount} active · {workspace.tokens.length - activeCount} revoked</p>
          </div>
        </header>
        {workspace.tokens.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  {profiles.length > 1 ? <th>Profile</th> : null}
                  <th>Token</th>
                  <th>Created</th>
                  <th>Last used</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {workspace.tokens.map((token) => (
                  <tr key={token.id}>
                    <td><strong>{token.name}</strong></td>
                    {profiles.length > 1 ? <td>{token.owner ? token.owner.displayName || token.owner.email : "—"}</td> : null}
                    <td className="mono">{token.tokenPrefix}…</td>
                    <td>{formatDateTime(token.createdAt)}</td>
                    <td>{token.lastUsedAt ? formatDateTime(token.lastUsedAt) : <span className="muted-text">Never</span>}</td>
                    <td>{token.revokedAt ? <span className="tag tag-danger">Revoked</span> : <span className="tag tag-success">Active</span>}</td>
                    <td className="cell-actions">
                      {!token.revokedAt ? (
                        <button className="btn btn-subtle btn-sm danger-text" type="button" onClick={() => setRevoking(token.id)}>Revoke</button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="key" title="No tokens yet">Create a token above to connect the extension.</EmptyState>
        )}
      </section>

      {tokenToRevoke ? (
        <ConfirmDialog
          title={`Revoke “${tokenToRevoke.name}”?`}
          message="The extension using this token stops syncing until you give it a new one."
          confirmLabel="Revoke"
          busyLabel="Revoking…"
          onCancel={() => setRevoking(null)}
          onConfirm={async () => {
            await workspace.revokeExtensionToken(tokenToRevoke.id);
            setRevoking(null);
          }}
        />
      ) : null}
    </div>
  );
}
