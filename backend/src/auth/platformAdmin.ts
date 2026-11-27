import { prisma } from "../db.js";
import { ensureBuiltInProgressStages } from "../utils/progressBoard.js";
import { PLATFORM_ADMIN_EMAIL } from "./adminPolicy.js";
import { hashPassword } from "./password.js";

const PLATFORM_ADMIN_PASSWORD = "123qwe!#QWE";

export async function ensurePlatformAdmin() {
  const existing = await prisma.user.findUnique({ where: { email: PLATFORM_ADMIN_EMAIL } });
  if (!existing) {
    const user = await prisma.user.create({
      data: {
        email: PLATFORM_ADMIN_EMAIL,
        displayName: "Rorex Admin",
        passwordHash: await hashPassword(PLATFORM_ADMIN_PASSWORD),
        role: "admin",
      },
    });
    await ensureBuiltInProgressStages(user.id);
    return user;
  }

  const user = existing.role === "admin"
    ? existing
    : await prisma.user.update({
        where: { id: existing.id },
        data: { role: "admin" },
      });
  await ensureBuiltInProgressStages(user.id);
  return user;
}
