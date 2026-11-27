export const PLATFORM_ADMIN_EMAIL = "admin@rorex.space";

export function isPlatformAdminEmail(email: string) {
  return email.trim().toLowerCase() === PLATFORM_ADMIN_EMAIL;
}

export function roleChangeError(input: {
  targetEmail: string;
  currentRole: "user" | "admin";
  nextRole: "user" | "admin";
  remainingAdmins: number;
}) {
  if (input.currentRole === input.nextRole) return null;
  if (isPlatformAdminEmail(input.targetEmail) && input.nextRole !== "admin") {
    return "The platform admin must remain an administrator.";
  }
  if (input.currentRole === "admin" && input.nextRole === "user" && input.remainingAdmins < 1) {
    return "At least one administrator is required.";
  }
  return null;
}

export function emailChangeError(currentEmail: string, nextEmail: string) {
  const normalized = nextEmail.trim().toLowerCase();
  if (normalized === currentEmail.trim().toLowerCase()) return null;
  if (isPlatformAdminEmail(currentEmail)) {
    return "The platform admin email cannot be changed.";
  }
  if (isPlatformAdminEmail(normalized)) {
    return "That email is reserved for the platform administrator.";
  }
  return null;
}

export function deleteUserError(input: {
  actorId: string;
  targetId: string;
  targetEmail: string;
}) {
  if (input.actorId === input.targetId) {
    return "You cannot delete the account you are signed in with.";
  }
  if (isPlatformAdminEmail(input.targetEmail)) {
    return "The platform admin account cannot be deleted.";
  }
  return null;
}
