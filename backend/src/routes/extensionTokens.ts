import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAuth } from "../auth/middleware.js";
import { randomToken, sha256 } from "../utils/crypto.js";
import { resolveProfileScope, resolveWritableProfileId, visibleOwnerWhere } from "../utils/profileScope.js";

const createTokenSchema = z.object({
  name: z.string().trim().min(1).max(80).default("Chrome Extension"),
  profileId: z.string().trim().min(1).optional(),
});

export const extensionTokensRouter = Router();

extensionTokensRouter.use(requireAuth);

extensionTokensRouter.get("/", async (req, res, next) => {
  try {
    const scope = await resolveProfileScope(req.query.profileIds, req.user!);
    const tokens = await prisma.extensionApiToken.findMany({
      where: { userId: { in: scope.ids } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
          },
        },
      },
    });
    res.json({
      tokens: tokens.map((token) => ({
        id: token.id,
        name: token.name,
        tokenPrefix: token.tokenPrefix,
        createdAt: token.createdAt,
        lastUsedAt: token.lastUsedAt,
        revokedAt: token.revokedAt,
        userId: token.user.id,
        owner: token.user,
      })),
    });
  } catch (error) {
    next(error);
  }
});

extensionTokensRouter.post("/", async (req, res, next) => {
  try {
    const input = createTokenSchema.parse(req.body);
    const ownerId = await resolveWritableProfileId(req.user!, input.profileId);
    const token = randomToken("rrx");
    const stored = await prisma.extensionApiToken.create({
      data: {
        userId: ownerId,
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
      where: { id: String(req.params.id || ""), ...visibleOwnerWhere(req.user!) },
      data: { revokedAt: new Date() },
    });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
