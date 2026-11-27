import { prisma } from "../src/db.js";
import { ensurePlatformAdmin } from "../src/auth/platformAdmin.js";

async function main() {
  await ensurePlatformAdmin();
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
