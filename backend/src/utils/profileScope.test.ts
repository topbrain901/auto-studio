import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("../db.js", () => ({
  prisma: {
    user: {
      findMany: mocks.findMany,
      findUnique: mocks.findUnique,
    },
  },
}));

import { editableProfileId, resolveProfileScope, resolveWritableProfileId, visibleOwnerWhere } from "./profileScope.js";

const profiles = [
  { id: "user-1", email: "one@example.test", displayName: "One", interviewPrompt: "", role: "user" as const },
  { id: "user-2", email: "two@example.test", displayName: "Two", interviewPrompt: "Ask about design.", role: "admin" as const },
];

const admin = { id: "user-2", role: "admin" as const };
const member = { id: "user-1", role: "user" as const };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockImplementation(async (args?: { where?: { id?: string } }) => {
    const id = args?.where?.id;
    return id ? profiles.filter((profile) => profile.id === id) : profiles;
  });
  mocks.findUnique.mockImplementation(async (args?: { where?: { id?: string } }) => {
    const id = args?.where?.id;
    return profiles.find((profile) => profile.id === id) ?? null;
  });
});

describe("profile scope", () => {
  it("lets an administrator select every profile by default", async () => {
    await expect(resolveProfileScope("all", admin)).resolves.toEqual({
      ids: ["user-1", "user-2"],
      profiles,
    });
  });

  it("keeps an administrator's requested subset and rejects unknown profiles", async () => {
    await expect(resolveProfileScope("user-1", admin)).resolves.toEqual({
      ids: ["user-1"],
      profiles: [profiles[0]],
    });
    await expect(resolveProfileScope("missing", admin)).rejects.toMatchObject({ status: 400 });
  });

  it("limits a regular user to their own profile", async () => {
    await expect(resolveProfileScope("all", member)).resolves.toEqual({
      ids: ["user-1"],
      profiles: [profiles[0]],
    });
    await expect(resolveProfileScope("user-1", member)).resolves.toEqual({
      ids: ["user-1"],
      profiles: [profiles[0]],
    });
    await expect(resolveProfileScope("user-2", member)).rejects.toMatchObject({ status: 403 });
    await expect(resolveProfileScope("user-1,user-2", member)).rejects.toMatchObject({ status: 403 });
    expect(visibleOwnerWhere(member)).toEqual({ userId: "user-1" });
    expect(visibleOwnerWhere(admin)).toEqual({});
  });

  it("lets an administrator edit any single profile and keeps a member on their own", () => {
    expect(editableProfileId(["user-1"], admin)).toBe("user-1");
    expect(editableProfileId(["user-1", "user-2"], admin)).toBeNull();
    expect(editableProfileId(["user-1"], member)).toBe("user-1");
    expect(editableProfileId(["user-2"], member)).toBeNull();
  });

  it("lets an administrator create records for another profile", async () => {
    await expect(resolveWritableProfileId(admin, "user-1")).resolves.toBe("user-1");
    await expect(resolveWritableProfileId(admin, "user-2")).resolves.toBe("user-2");
    await expect(resolveWritableProfileId(admin)).resolves.toBe("user-2");
    await expect(resolveWritableProfileId(member, "user-1")).resolves.toBe("user-1");
    await expect(resolveWritableProfileId(member, "user-2")).rejects.toMatchObject({ status: 403 });
    await expect(resolveWritableProfileId(admin, "missing")).rejects.toMatchObject({ status: 404 });
  });
});
