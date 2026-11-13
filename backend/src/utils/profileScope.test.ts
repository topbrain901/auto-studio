import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
}));

vi.mock("../db.js", () => ({
  prisma: {
    user: {
      findMany: mocks.findMany,
    },
  },
}));

import { isSelfOnlyScope, resolveProfileScope } from "./profileScope.js";

const profiles = [
  { id: "user-1", email: "one@example.test", displayName: "One", interviewPrompt: "", role: "user" as const },
  { id: "user-2", email: "two@example.test", displayName: "Two", interviewPrompt: "Ask about design.", role: "admin" as const },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue(profiles);
});

describe("profile scope", () => {
  it("selects every profile by default", async () => {
    await expect(resolveProfileScope("all")).resolves.toEqual({
      ids: ["user-1", "user-2"],
      profiles,
    });
  });

  it("keeps the requested subset and rejects unknown profiles", async () => {
    await expect(resolveProfileScope("user-2")).resolves.toEqual({
      ids: ["user-2"],
      profiles: [profiles[1]],
    });
    await expect(resolveProfileScope("missing")).rejects.toMatchObject({ status: 400 });
  });

  it("identifies the signed-in user's private editing scope", () => {
    expect(isSelfOnlyScope(["user-1"], "user-1")).toBe(true);
    expect(isSelfOnlyScope(["user-1", "user-2"], "user-1")).toBe(false);
    expect(isSelfOnlyScope(["user-2"], "user-1")).toBe(false);
  });
});
