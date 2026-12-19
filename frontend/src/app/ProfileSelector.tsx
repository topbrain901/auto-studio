import type { ProfileSummary } from "@rorex/shared";
import { useState } from "react";
import { profileLabel } from "@/lib/format";
import { Avatar } from "@/ui/common";
import { Icon } from "@/ui/Icon";
import { Popover } from "@/ui/Popover";

export function ProfileSelector({
  profiles,
  selectedIds,
  currentUserId,
  onChange,
}: {
  profiles: ProfileSummary[];
  selectedIds: string[];
  currentUserId: string | undefined;
  onChange: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const selected = new Set(selectedIds);
  const visible = profiles.filter((profile) =>
    `${profile.displayName || ""} ${profile.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  const allSelected = profiles.length > 0 && selectedIds.length === profiles.length;
  const single = selectedIds.length === 1 ? profiles.find((profile) => profile.id === selectedIds[0]) : undefined;
  const summary = allSelected ? "All profiles" : single ? profileLabel(single) : `${selectedIds.length} profiles`;

  function toggle(id: string) {
    const next = selected.has(id) ? selectedIds.filter((selectedId) => selectedId !== id) : [...selectedIds, id];
    if (next.length) onChange(next);
  }

  return (
    <Popover
      align="end"
      label="Choose profiles"
      className="profile-picker"
      trigger={(props) => (
        <button {...props} className="btn btn-subtle on-brand profile-trigger" type="button" title="Choose which profiles to show">
          <Icon name="people" size={18} />
          <span className="profile-trigger-label">{summary}</span>
          <Icon name="chevronDown" size={14} />
        </button>
      )}
    >
      {() => (
        <>
          <div className="profile-picker-head">
            <strong>Profiles</strong>
            <span>{selectedIds.length} of {profiles.length} shown</span>
          </div>
          <label className="search-box">
            <Icon name="search" size={16} />
            <input type="search" placeholder="Find a profile" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <div className="profile-picker-actions">
            <button type="button" className="btn btn-sm" onClick={() => onChange(profiles.map((profile) => profile.id))}>Select all</button>
            <button type="button" className="btn btn-sm" disabled={!currentUserId} onClick={() => currentUserId && onChange([currentUserId])}>Only me</button>
          </div>
          <div className="profile-picker-list">
            {visible.map((profile) => (
              <label className="profile-option" key={profile.id}>
                <input type="checkbox" className="checkbox" checked={selected.has(profile.id)} onChange={() => toggle(profile.id)} />
                <Avatar name={profileLabel(profile)} size={28} />
                <span>
                  <strong>{profileLabel(profile)}{profile.id === currentUserId ? " (you)" : ""}</strong>
                  {profile.displayName ? <small>{profile.email}</small> : null}
                </span>
              </label>
            ))}
            {!visible.length ? <p className="muted-text">No profiles found.</p> : null}
          </div>
        </>
      )}
    </Popover>
  );
}
