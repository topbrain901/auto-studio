import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../auth/middleware.js";
import { randomToken, sha256 } from "../utils/crypto.js";

const createTokenSchema = z.object({
  name: z.string().trim().min(1).max(80).default("Chrome Extension"),
});

export const extensionTokensRouter = Router();

extensionTokensRouter.use(requireAuth);

extensionTokensRouter.get("/", async (req, res, next) => {
  try {
    const tokens = await prisma.extensionApiToken.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
    });
    res.json({ tokens });
  } catch (error) {
    next(error);
  }
});

extensionTokensRouter.post("/", async (req, res, next) => {
  try {
    const input = createTokenSchema.parse(req.body);
    const token = randomToken("rrx");
    const stored = await prisma.extensionApiToken.create({
      data: {
        userId: req.user!.id,
        name: input.name,
        tokenHash: sha256(token),
        tokenPrefix: token.slice(0, 12),
        tokenSecret: token,
      },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        createdAt: true,
      },
    });
    res.status(201).json({ token, record: stored });
  } catch (error) {
    next(error);
  }
});

extensionTokensRouter.delete("/:id", async (req, res, next) => {
  try {
    await prisma.extensionApiToken.updateMany({
      where: { id: req.params.id, userId: req.user!.id },
      data: { revokedAt: new Date() },
    });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
