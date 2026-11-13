import type { ProfileSummary } from "@rorex/shared";
import { prisma } from "../db.js";

const profileSelect = {
  id: true,
  email: true,
  displayName: true,
  interviewPrompt: true,
  role: true,
} as const;

export async function listProfiles(): Promise<ProfileSummary[]> {
  return prisma.user.findMany({
    select: profileSelect,
    orderBy: [
      { displayName: "asc" },
      { email: "asc" },
    ],
  });
}

export async function resolveProfileScope(value: unknown): Promise<{
  ids: string[];
  profiles: ProfileSummary[];
}> {
  const requested = typeof value === "string" ? value.trim() : "all";
  const allProfiles = await listProfiles();
  if (!requested || requested === "all") {
    return { ids: allProfiles.map((profile) => profile.id), profiles: allProfiles };
  }

  const requestedIds = Array.from(new Set(
    requested.split(",").map((id) => id.trim()).filter(Boolean),
  ));
  const requestedSet = new Set(requestedIds);
  const profiles = allProfiles.filter((profile) => requestedSet.has(profile.id));
  if (profiles.length !== requestedIds.length) {
    throw Object.assign(new Error("One or more selected profiles do not exist."), { status: 400 });
  }
  return { ids: profiles.map((profile) => profile.id), profiles };
}

export function isSelfOnlyScope(ids: string[], currentUserId: string) {
  return ids.length === 1 && ids[0] === currentUserId;
}
