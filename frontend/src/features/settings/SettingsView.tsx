import { type FormEvent, useEffect, useState } from "react";
import { useWorkspace } from "@/app/workspaceState";
import { profileLabel } from "@/lib/format";
import { useTheme, type ThemePreference } from "@/theme/theme";
import { Avatar, MessageBar, PageHeader } from "@/ui/common";
import { Icon, type IconName } from "@/ui/Icon";

type Section = "appearance" | "prompt" | "account";

const SECTIONS: Array<{ value: Section; label: string; icon: IconName }> = [
  { value: "appearance", label: "Appearance", icon: "sun" },
  { value: "prompt", label: "Interview prompt", icon: "sparkle" },
  { value: "account", label: "Account", icon: "person" },
];

export function SettingsView() {
  const [section, setSection] = useState<Section>("appearance");
  return (
    <div className="page">
      <PageHeader title="Settings" icon="settings" description="Personalize Paul and manage your account." />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={section === item.value ? "settings-nav-item active" : "settings-nav-item"}
              aria-current={section === item.value ? "page" : undefined}
              onClick={() => setSection(item.value)}
            >
              <Icon name={item.icon} size={18} /> {item.label}
            </button>
          ))}
        </nav>
        <div className="settings-content">
          {section === "appearance" ? <AppearanceSettings /> : null}
          {section === "prompt" ? <PromptSettings /> : null}
          {section === "account" ? <AccountSettings /> : null}
        </div>
      </div>
    </div>
  );
}

function AppearanceSettings() {
  const { preference, setPreference } = useTheme();
  const options: Array<{ value: ThemePreference; label: string; description: string }> = [
    { value: "light", label: "Light", description: "Bright surfaces for daytime work." },
    { value: "dark", label: "Dark", description: "Easier on the eyes in low light." },
    { value: "system", label: "System", description: "Follow your device setting." },
  ];
  return (
    <section className="card">
      <header className="card-header">
        <div>
          <h2>Theme</h2>
          <p>Choose how Paul looks on this device.</p>
        </div>
      </header>
      <div className="theme-options" role="radiogroup" aria-label="Theme">
        {options.map((option) => (
          <label key={option.value} className={`theme-option${preference === option.value ? " selected" : ""}`}>
            <input type="radio" name="theme" className="sr-only" checked={preference === option.value} onChange={() => setPreference(option.value)} />
            <span className={`theme-preview preview-${option.value}`} aria-hidden="true">
              <span className="tp-header" />
              <span className="tp-nav" />
              <span className="tp-body"><span /><span /><span /></span>
            </span>
            <span className="theme-option-text">
              <strong>{option.label}</strong>
              <small>{option.description}</small>
            </span>
            <span className="radio-mark" aria-hidden="true" />
          </label>
        ))}
      </div>
    </section>
  );
}

function PromptSettings() {
  const workspace = useWorkspace();
  const profiles = workspace.managedProfiles;
  const profileKey = profiles.map((profile) => profile.id).join(",");
  const [profileId, setProfileId] = useState(profiles[0]?.id || workspace.user?.id || "");
  const profile = profiles.find((item) => item.id === profileId) || profiles[0] || null;
  const [prompt, setPrompt] = useState(profile?.interviewPrompt || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setProfileId((current) => profiles.some((item) => item.id === current) ? current : (profiles[0]?.id || ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileKey]);

  useEffect(() => {
    setPrompt(profile?.interviewPrompt || "");
    setSaved(false);
    setError("");
    // A successful save writes the same profile id back, so this keeps the confirmation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await workspace.saveInterviewPrompt(prompt, profile.id);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the interview prompt.");
    } finally {
      setSaving(false);
    }
  }

  const profileName = profile ? profileLabel(profile) : "this account";
  const dirty = prompt !== (profile?.interviewPrompt || "");

  return (
    <section className="card">
      <header className="card-header">
        <div>
          <h2>Interview prompt</h2>
          <p>Added after the job description and resume when you copy an <strong>interview pack</strong> from an application.</p>
        </div>
      </header>
      <form className="card-body stack" onSubmit={(event) => void save(event)}>
        {profiles.length > 1 ? (
          <label className="field field-inline">
            <span className="field-label">Profile</span>
            <select className="select" value={profile?.id || ""} onChange={(change) => setProfileId(change.target.value)}>
              {profiles.map((item) => <option key={item.id} value={item.id}>{profileLabel(item)}</option>)}
            </select>
          </label>
        ) : null}
        <label className="field">
          <span className="field-label">Prompt for {profileName}</span>
          <textarea
            className="textarea"
            rows={10}
            value={prompt}
            placeholder="For example: Act as the interviewer for this role. Ask me one question at a time…"
            onChange={(change) => {
              setPrompt(change.target.value);
              setSaved(false);
            }}
          />
        </label>
        {saved ? <MessageBar tone="success">Saved for {profileName}.</MessageBar> : null}
        {error ? <MessageBar tone="error">{error}</MessageBar> : null}
        <div className="form-actions">
          <button className="btn btn-primary" type="submit" disabled={!profile || saving || !dirty}>{saving ? "Saving…" : "Save prompt"}</button>
          {dirty ? <button className="btn" type="button" onClick={() => setPrompt(profile?.interviewPrompt || "")}>Discard changes</button> : null}
        </div>
      </form>
    </section>
  );
}

function AccountSettings() {
  const workspace = useWorkspace();
  const user = workspace.user;
  if (!user) return null;
  const name = user.displayName || user.email;
  return (
    <section className="card">
      <header className="card-header">
        <div>
          <h2>Account</h2>
          <p>Ask an administrator to change your email, name or password.</p>
        </div>
      </header>
      <div className="card-body">
        <div className="persona-large">
          <Avatar name={name} size={64} />
          <div>
            <strong>{name}</strong>
            <span>{user.email}</span>
            <span className={`role-tag${user.role === "admin" ? " admin" : ""}`}>{user.role === "admin" ? "Administrator" : "Member"}</span>
          </div>
        </div>
        <dl className="property-grid">
          <div><dt>Email</dt><dd>{user.email}</dd></div>
          <div><dt>Display name</dt><dd>{user.displayName || <span className="muted-text">Not set</span>}</dd></div>
          <div><dt>Role</dt><dd>{user.role === "admin" ? "Administrator" : "Member"}</dd></div>
          <div><dt>Profiles in view</dt><dd>{workspace.managedProfiles.length} of {workspace.profiles.length}</dd></div>
        </dl>
        <div className="form-actions">
          <button className="btn" type="button" onClick={() => void workspace.signOut()}>
            <Icon name="signOut" size={18} /> Sign out
          </button>
        </div>
      </div>
    </section>
  );
}
