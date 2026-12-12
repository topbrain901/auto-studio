import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { ZodError } from "zod";
import { env } from "./config.js";
import { prisma } from "./db.js";
import { appSecretsRouter } from "./routes/appSecrets.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { companyValidationRouter } from "./routes/companyValidation.js";
import { calendarRouter } from "./routes/calendar.js";
import { googleCalendarRouter } from "./routes/googleCalendar.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { extensionTokensRouter } from "./routes/extensionTokens.js";
import { progressBoardRouter } from "./routes/progressBoard.js";
import { profilesRouter } from "./routes/profiles.js";
import { resumeEventsRouter } from "./routes/resumeEvents.js";
import { scrapedJobsRouter } from "./routes/scrapedJobs.js";
import { savedFiltersRouter } from "./routes/savedFilters.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(currentDir, "../public");
const frontendIndex = path.join(frontendDir, "index.html");

type AppOptions = {
  readinessCheck?: () => Promise<unknown>;
};

export function createApp(options: AppOptions = {}) {
  const app = express();
  const readinessCheck = options.readinessCheck ?? (() => prisma.$queryRaw`SELECT 1`);
  const allowedOrigins = new Set(
    env.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
  );

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": null,
      },
    },
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
  }));
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      exposedHeaders: ["Content-Disposition"],
    }),
  );
  app.use(express.json({ limit: "10mb" }));
  app.use(cookieParser());

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "rorex-api" });
  });

  app.get("/ready", async (_req, res) => {
    try {
      await readinessCheck();
      res.json({ ok: true, service: "rorex-api", database: "ready" });
    } catch (error) {
      console.error("Readiness check failed:", error);
      res.status(503).json({ ok: false, service: "rorex-api", database: "unavailable" });
    }
  });

  app.use("/", googleCalendarRouter);
  app.use("/auth", authRouter);
  app.use("/admin", adminRouter);
  app.use("/profiles", profilesRouter);
  app.use("/", resumeEventsRouter);
  app.use("/", progressBoardRouter);
  app.use("/", calendarRouter);
  app.use("/dashboard", dashboardRouter);
  app.use("/extension-tokens", extensionTokensRouter);
  app.use("/extension/company-validation", companyValidationRouter);
  app.use("/extension/jobs", scrapedJobsRouter);
  app.use("/saved-filters", savedFiltersRouter);
  app.use("/app-secrets", appSecretsRouter);

  if (existsSync(frontendIndex)) {
    app.use(express.static(frontendDir));
    app.use((req, res, next) => {
      if (req.method === "GET" && req.accepts("html")) {
        res.sendFile(frontendIndex);
        return;
      }
      next();
    });
  }

  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof ZodError) {
      res.status(400).json({ error: "Validation failed.", issues: error.issues });
      return;
    }

    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const explicitStatus = typeof error === "object" && error && "status" in error
      ? Number((error as { status?: unknown }).status)
      : 0;
    const status = explicitStatus >= 400 && explicitStatus <= 599
      ? explicitStatus
      : message.includes("not found") ? 404 : 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: message });
  });

  return app;
}
