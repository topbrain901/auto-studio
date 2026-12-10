import type { ProfileSummary, UserRole } from "@rorex/shared";
import { prisma } from "../db.js";

const profileSelect = {
  id: true,
  email: true,
  displayName: true,
  interviewPrompt: true,
  role: true,
} as const;

export type ProfileViewer = {
  id: string;
  role: UserRole;
};

export function canViewAllProfiles(viewer: ProfileViewer) {
  return viewer.role === "admin";
}

/** Limit a record lookup to the viewer unless they are an administrator. */
export function visibleOwnerWhere(viewer: ProfileViewer): { userId?: string } {
  return canViewAllProfiles(viewer) ? {} : { userId: viewer.id };
}

export async function listProfiles(viewer: ProfileViewer): Promise<ProfileSummary[]> {
  return prisma.user.findMany({
    where: canViewAllProfiles(viewer) ? undefined : { id: viewer.id },
    select: profileSelect,
    orderBy: [
      { displayName: "asc" },
      { email: "asc" },
    ],
  });
}

export async function resolveProfileScope(value: unknown, viewer: ProfileViewer): Promise<{
  ids: string[];
  profiles: ProfileSummary[];
}> {
  const requested = typeof value === "string" ? value.trim() : "all";
  const visibleProfiles = await listProfiles(viewer);
  if (!requested || requested === "all") {
    return { ids: visibleProfiles.map((profile) => profile.id), profiles: visibleProfiles };
  }

  const requestedIds = Array.from(new Set(
    requested.split(",").map((id) => id.trim()).filter(Boolean),
  ));
  const requestedSet = new Set(requestedIds);
  const profiles = visibleProfiles.filter((profile) => requestedSet.has(profile.id));
  if (profiles.length !== requestedIds.length) {
    if (!canViewAllProfiles(viewer)) {
      throw Object.assign(new Error("You can only view your own profile."), { status: 403 });
    }
    throw Object.assign(new Error("One or more selected profiles do not exist."), { status: 400 });
  }
  return { ids: profiles.map((profile) => profile.id), profiles };
}

/** The one profile whose workspace can be edited, or null when the selection spans several profiles. */
export function editableProfileId(ids: string[], viewer: ProfileViewer) {
  if (ids.length !== 1) return null;
  const id = ids[0];
  if (!id) return null;
  if (id === viewer.id || canViewAllProfiles(viewer)) return id;
  return null;
}

/** Profile that should own a newly created record. Administrators may name any profile. */
export async function resolveWritableProfileId(viewer: ProfileViewer, requestedId?: string | null) {
  const ownerId = requestedId?.trim() || viewer.id;
  if (ownerId === viewer.id) return viewer.id;
  if (!canViewAllProfiles(viewer)) {
    throw Object.assign(new Error("You can only change your own profile."), { status: 403 });
  }
  const profile = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { id: true },
  });
  if (!profile) {
    throw Object.assign(new Error("Selected profile does not exist."), { status: 404 });
  }
  return profile.id;
}
