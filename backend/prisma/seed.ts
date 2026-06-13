import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth/password.js";

const prisma = new PrismaClient();

async function main() {
  const email = "admin@rorex.local";
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      displayName: "Rorex Admin",
      passwordHash: await hashPassword("ChangeMe123!"),
      role: "admin",
    },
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
