import { PrismaClient } from "@prisma/client";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@rorex/shared";
import { hashPassword } from "../src/auth/password.js";

const prisma = new PrismaClient();
const BUILT_IN_STAGE_NAMES: Record<ApplicationStatus, string> = {
  TAILORED: "Tailored",
  APPLIED: "Applied",
  SCREENING: "Screening",
  HR_CALL: "HR Call",
  TECHNICAL: "Technical",
  FINAL: "Final",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
  WITHDRAWN: "Withdrawn",
};

async function main() {
  const email = "admin@rorex.local";
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      displayName: "Rorex Admin",
      passwordHash: await hashPassword("ChangeMe123!"),
      role: "admin",
    },
  });
  await prisma.progressStage.createMany({
    data: APPLICATION_STATUSES.map((status, position) => ({
      userId: user.id,
      name: BUILT_IN_STAGE_NAMES[status],
      status,
      position,
      isSystem: true,
    })),
    skipDuplicates: true,
  });
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
