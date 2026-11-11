import { Router } from "express";
import { requireAuth } from "../auth/middleware.js";
import { listProfiles } from "../utils/profileScope.js";

export const profilesRouter = Router();

profilesRouter.get("/", requireAuth, async (_req, res, next) => {
  try {
    res.json({ profiles: await listProfiles() });
  } catch (error) {
    next(error);
  }
});
