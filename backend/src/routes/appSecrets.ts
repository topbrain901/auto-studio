import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../auth/middleware.js";
import { rotateJwtSecret } from "../auth/secrets.js";

const rotateSecretSchema = z.object({
  key: z.enum(["access", "refresh"]),
});

export const appSecretsRouter = Router();

appSecretsRouter.use(requireAuth, requireAdmin);

appSecretsRouter.post("/rotate", async (req, res, next) => {
  try {
    const input = rotateSecretSchema.parse(req.body);
    const result = await rotateJwtSecret(input.key);
    res.json({
      ok: true,
      rotated: result.key,
      updatedAt: result.updatedAt,
    });
  } catch (error) {
    next(error);
  }
});
