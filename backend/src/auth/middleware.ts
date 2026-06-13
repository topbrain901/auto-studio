import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db.js";
import { verifyAccessToken } from "./jwt.js";
import { extractBearerToken, sha256 } from "../utils/crypto.js";

export type RequestUser = {
  id: string;
  email: string;
  role: "user" | "admin";
};

declare global {
  namespace Express {
    interface Request {
      user?: RequestUser;
      extensionTokenId?: string;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: "Missing access token." });
    return;
  }

  try {
    const payload = await verifyAccessToken(token);
    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired access token." });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "Admin access required." });
    return;
  }
  next();
}

export async function requireExtensionAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: "Missing extension token." });
    return;
  }

  const tokenHash = sha256(token);
  const stored = await prisma.extensionApiToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!stored || stored.revokedAt) {
    res.status(401).json({ error: "Invalid extension token." });
    return;
  }

  req.user = {
    id: stored.user.id,
    email: stored.user.email,
    role: stored.user.role,
  };
  req.extensionTokenId = stored.id;

  await prisma.extensionApiToken.update({
    where: { id: stored.id },
    data: { lastUsedAt: new Date() },
  });

  next();
}
