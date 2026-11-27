import { ensurePlatformAdmin } from "./auth/platformAdmin.js";
import { createApp } from "./app.js";
import { env } from "./config.js";
import { prisma } from "./db.js";

async function startServer() {
  await prisma.$connect();
  await ensurePlatformAdmin();
  const databaseUrl = new URL(env.DATABASE_URL);
  const databaseName = databaseUrl.pathname.replace(/^\//, "");
  const databaseSchema = databaseUrl.searchParams.get("schema") ?? "public";
  console.log(
    `Database connected successfully: ${databaseUrl.hostname}:${databaseUrl.port || "5432"}/${databaseName} (schema: ${databaseSchema})`,
  );

  const app = createApp();
  const server = app.listen(env.API_PORT, env.API_HOST, () => {
    console.log(`Rorex API listening on http://${env.API_HOST}:${env.API_PORT}`);
  });
  let shuttingDown = false;

  server.on("error", (error) => {
    console.error("Rorex API server error:", error);
    process.exitCode = 1;
  });

  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down gracefully.`);

    const forceExit = setTimeout(() => {
      console.error("Graceful shutdown timed out.");
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close(async (error) => {
      clearTimeout(forceExit);
      await prisma.$disconnect();
      if (error) {
        console.error("Failed to close API server:", error);
        process.exit(1);
      }
      process.exit(0);
    });
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

startServer().catch(async (error) => {
  console.error("Rorex API failed to start:", error);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
