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

export function isSelfOnlyScope(ids: string[], currentUserId: string) {
  return ids.length === 1 && ids[0] === currentUserId;
}
