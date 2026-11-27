import { describe, expect, it } from "vitest";
import { deleteUserError, emailChangeError, isPlatformAdminEmail, roleChangeError } from "./adminPolicy.js";

describe("admin authorization policy", () => {
  it("recognizes the platform administrator email", () => {
    expect(isPlatformAdminEmail(" Admin@Rorex.Space ")).toBe(true);
    expect(isPlatformAdminEmail("user@rorex.space")).toBe(false);
  });

  it("keeps the platform administrator in the admin role", () => {
    expect(roleChangeError({
      targetEmail: "admin@rorex.space",
      currentRole: "admin",
      nextRole: "user",
      remainingAdmins: 2,
    })).toMatch(/platform admin/i);
  });

  it("requires at least one administrator", () => {
    expect(roleChangeError({
      targetEmail: "owner@example.com",
      currentRole: "admin",
      nextRole: "user",
      remainingAdmins: 0,
    })).toMatch(/at least one/i);
    expect(roleChangeError({
      targetEmail: "owner@example.com",
      currentRole: "admin",
      nextRole: "user",
      remainingAdmins: 1,
    })).toBeNull();
  });

  it("protects the platform administrator email", () => {
    expect(emailChangeError("admin@rorex.space", "other@rorex.space")).toMatch(/cannot be changed/i);
    expect(emailChangeError("owner@example.com", "admin@rorex.space")).toMatch(/reserved/i);
    expect(emailChangeError("owner@example.com", "owner@example.com")).toBeNull();
  });

  it("blocks deleting the signed-in account and the platform administrator", () => {
    expect(deleteUserError({
      actorId: "a",
      targetId: "a",
      targetEmail: "a@example.com",
    })).toMatch(/signed in/i);
    expect(deleteUserError({
      actorId: "a",
      targetId: "b",
      targetEmail: "admin@rorex.space",
    })).toMatch(/cannot be deleted/i);
    expect(deleteUserError({
      actorId: "a",
      targetId: "b",
      targetEmail: "b@example.com",
    })).toBeNull();
  });
});
