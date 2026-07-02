import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { ZodError } from "zod";
import { env } from "./config.js";
import { appSecretsRouter } from "./routes/appSecrets.js";
import { authRouter } from "./routes/auth.js";
import { companyValidationRouter } from "./routes/companyValidation.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { extensionTokensRouter } from "./routes/extensionTokens.js";
import { resumeEventsRouter } from "./routes/resumeEvents.js";
import { savedFiltersRouter } from "./routes/savedFilters.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: true,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "10mb" }));
  app.use(cookieParser());

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "rorex-api" });
  });

  app.use("/auth", authRouter);
  app.use("/", resumeEventsRouter);
  app.use("/dashboard", dashboardRouter);
  app.use("/extension-tokens", extensionTokensRouter);
  app.use("/extension/company-validation", companyValidationRouter);
  app.use("/saved-filters", savedFiltersRouter);
  app.use("/app-secrets", appSecretsRouter);

  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof ZodError) {
      res.status(400).json({ error: "Validation failed.", issues: error.issues });
      return;
    }

    const message = error instanceof Error ? error.message : "Unexpected server error.";
    const status = message.includes("not found") ? 404 : 500;
    if (status === 500) console.error(error);
    res.status(status).json({ error: message });
  });

  return app;
}
