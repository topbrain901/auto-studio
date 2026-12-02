import { Router } from "express";
import { requireAuth } from "../auth/middleware.js";
import { listProfiles } from "../utils/profileScope.js";

export const profilesRouter = Router();

profilesRouter.get("/", requireAuth, async (req, res, next) => {
  try {
    res.json({ profiles: await listProfiles(req.user!) });
  } catch (error) {
    next(error);
  }
});
