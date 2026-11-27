import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireAdmin, requireAuth } from "../auth/middleware.js";
import {
  deleteUserError,
  emailChangeError,
  isPlatformAdminEmail,
  roleChangeError,
} from "../auth/adminPolicy.js";
import { hashPassword } from "../auth/password.js";
import { revokeUserSessions, signAccessToken } from "../auth/jwt.js";
import { REFRESH_COOKIE } from "./auth.js";
import { randomToken, sha256 } from "../utils/crypto.js";
import { ensureBuiltInProgressStages } from "../utils/progressBoard.js";

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(1).max(120).optional(),
  role: z.enum(["user", "admin"]).default("user"),
});

const updateUserSchema = z.object({
  email: z.string().email().optional(),
  displayName: z.string().trim().max(120).nullable().optional(),
  role: z.enum(["user", "admin"]).optional(),
  password: z.string().min(8).max(200).optional(),
  interviewPrompt: z.string().max(20_000).optional(),
}).refine((value) => (
  value.email !== undefined
  || value.displayName !== undefined
  || value.role !== undefined
  || value.password !== undefined
  || value.interviewPrompt !== undefined
), {
  message: "Provide an account field to update.",
});

const setPasswordSchema = z.object({
  password: z.string().min(8).max(200),
});

const createTokenSchema = z.object({
  name: z.string().trim().min(1).max(80).default("Chrome Extension"),
});

const renameTokenSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function routeParam(value: string | string[] | undefined) {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) throw httpError(400, "Missing id.");
  return id;
}

function userDirectorySelect(now: Date) {
  return {
    id: true,
    email: true,
    displayName: true,
    interviewPrompt: true,
    role: true,
    createdAt: true,
    updatedAt: true,
    extensionApiTokens: {
      select: { revokedAt: true, lastUsedAt: true },
    },
    refreshTokens: {
      where: { revokedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    },
    _count: { select: { resumeEvents: true } },
  } as const;
}

type DirectoryUser = {
  id: string;
  email: string;
  displayName: string | null;
  interviewPrompt: string;
  role: "user" | "admin";
  createdAt: Date;
  updatedAt: Date;
  extensionApiTokens: Array<{ revokedAt: Date | null; lastUsedAt: Date | null }>;
  refreshTokens: Array<{ id: string }>;
  _count: { resumeEvents: number };
};

function directoryRank(user: { email: string; role: "user" | "admin" }) {
  if (isPlatformAdminEmail(user.email)) return 0;
  if (user.role === "admin") return 1;
  return 2;
}

function publicAdminUser(user: DirectoryUser) {
  const lastUsed = user.extensionApiTokens.reduce<Date | null>((latest, token) => {
    if (!token.lastUsedAt) return latest;
    if (!latest || token.lastUsedAt > latest) return token.lastUsedAt;
    return latest;
  }, null);
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    interviewPrompt: user.interviewPrompt,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    isPlatformAdmin: isPlatformAdminEmail(user.email),
    activeTokenCount: user.extensionApiTokens.filter((token) => !token.revokedAt).length,
    revokedTokenCount: user.extensionApiTokens.filter((token) => Boolean(token.revokedAt)).length,
    activeSessionCount: user.refreshTokens.length,
    resumeEventCount: user._count.resumeEvents,
    lastTokenUsedAt: lastUsed?.toISOString() ?? null,
  };
}

function publicToken(token: {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  tokenSecret: string | null;
  revokedAt: Date | null;
}) {
  return {
    id: token.id,
    userId: token.userId,
    name: token.name,
    tokenPrefix: token.tokenPrefix,
    secret: token.tokenSecret,
    createdAt: token.createdAt.toISOString(),
    lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
    revokedAt: token.revokedAt?.toISOString() ?? null,
  };
}

async function loadUser(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: userDirectorySelect(new Date()),
  });
  if (!user) throw httpError(404, "User not found.");
  return user;
}

async function loadToken(userId: string, tokenId: string) {
  const token = await prisma.extensionApiToken.findFirst({
    where: { id: tokenId, userId },
  });
  if (!token) throw httpError(404, "Extension token not found.");
  return token;
}

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/overview", async (_req, res, next) => {
  try {
    const now = new Date();
    const [users, admins, activeTokens, revokedTokens, activeSessions] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "admin" } }),
      prisma.extensionApiToken.count({ where: { revokedAt: null } }),
      prisma.extensionApiToken.count({ where: { revokedAt: { not: null } } }),
      prisma.refreshToken.count({ where: { revokedAt: null, expiresAt: { gt: now } } }),
    ]);
    res.json({ users, admins, activeTokens, revokedTokens, activeSessions });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/users", async (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const role = req.query.role === "admin" || req.query.role === "user" ? req.query.role : undefined;
    const users = await prisma.user.findMany({
      where: {
        ...(role ? { role } : {}),
        ...(q
          ? {
              OR: [
                { email: { contains: q, mode: "insensitive" } },
                { displayName: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { email: "asc" },
      select: userDirectorySelect(new Date()),
    });
    users.sort((left, right) => directoryRank(left) - directoryRank(right) || left.email.localeCompare(right.email));
    res.json({ users: users.map(publicAdminUser) });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/users", async (req, res, next) => {
  try {
    const input = createUserSchema.parse(req.body);
    const email = input.email.toLowerCase();
    if (isPlatformAdminEmail(email)) {
      throw httpError(409, "That email is reserved for the platform administrator.");
    }
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw httpError(409, "Email is already registered.");

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(input.password),
        displayName: input.displayName,
        role: input.role,
      },
      select: { id: true },
    });
    await ensureBuiltInProgressStages(user.id);
    res.status(201).json({ user: publicAdminUser(await loadUser(user.id)) });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/users/:userId", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const input = updateUserSchema.parse(req.body);
    const current = await loadUser(userId);
    const email = input.email?.toLowerCase();
    if (email) {
      const emailError = emailChangeError(current.email, email);
      if (emailError) throw httpError(400, emailError);
      if (email !== current.email) {
        const taken = await prisma.user.findUnique({ where: { email } });
        if (taken) throw httpError(409, "Email is already registered.");
      }
    }

    const nextRole = input.role ?? current.role;
    const remainingAdmins = await prisma.user.count({
      where: { role: "admin", NOT: { id: current.id } },
    });
    const roleError = roleChangeError({
      targetEmail: current.email,
      currentRole: current.role,
      nextRole,
      remainingAdmins,
    });
    if (roleError) throw httpError(400, roleError);

    const displayName = input.displayName === undefined
      ? undefined
      : input.displayName?.trim() || null;
    const emailChanged = Boolean(email && email !== current.email);
    const roleChanged = nextRole !== current.role;
    const passwordChanged = Boolean(input.password);

    await prisma.user.update({
      where: { id: current.id },
      data: {
        ...(emailChanged ? { email } : {}),
        ...(displayName !== undefined ? { displayName } : {}),
        ...(roleChanged ? { role: nextRole } : {}),
        ...(input.interviewPrompt !== undefined ? { interviewPrompt: input.interviewPrompt } : {}),
        ...(passwordChanged ? { passwordHash: await hashPassword(input.password!) } : {}),
      },
    });

    if (emailChanged || roleChanged || passwordChanged) {
      const except = current.id === req.user!.id ? String(req.cookies?.[REFRESH_COOKIE] || "") : "";
      await revokeUserSessions(current.id, except);
    }

    const updated = await loadUser(current.id);
    const accessToken = current.id === req.user!.id && (emailChanged || roleChanged)
      ? await signAccessToken({ sub: updated.id, email: updated.email, role: updated.role })
      : undefined;
    res.json({ user: publicAdminUser(updated), accessToken });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/users/:userId/password", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const input = setPasswordSchema.parse(req.body);
    const current = await loadUser(userId);
    await prisma.user.update({
      where: { id: current.id },
      data: { passwordHash: await hashPassword(input.password) },
    });
    const except = current.id === req.user!.id ? String(req.cookies?.[REFRESH_COOKIE] || "") : "";
    const revoked = await revokeUserSessions(current.id, except);
    res.json({ ok: true, sessionsRevoked: revoked.count });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/users/:userId/sessions/revoke", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const current = await loadUser(userId);
    const except = current.id === req.user!.id ? String(req.cookies?.[REFRESH_COOKIE] || "") : "";
    const revoked = await revokeUserSessions(current.id, except);
    res.json({ sessionsRevoked: revoked.count });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/users/:userId", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const current = await loadUser(userId);
    const errorMessage = deleteUserError({
      actorId: req.user!.id,
      targetId: current.id,
      targetEmail: current.email,
    });
    if (errorMessage) throw httpError(400, errorMessage);
    await prisma.user.delete({ where: { id: current.id } });
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/tokens", async (_req, res, next) => {
  try {
    const tokens = await prisma.extensionApiToken.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, email: true, displayName: true } },
      },
    });
    res.json({
      tokens: tokens.map((token) => ({
        ...publicToken(token),
        userEmail: token.user.email,
        userName: token.user.displayName,
      })),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get("/users/:userId/tokens", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    await loadUser(userId);
    const tokens = await prisma.extensionApiToken.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    res.json({ tokens: tokens.map(publicToken) });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/users/:userId/tokens", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const input = createTokenSchema.parse(req.body ?? {});
    await loadUser(userId);
    const token = randomToken("rrx");
    const stored = await prisma.extensionApiToken.create({
      data: {
        userId,
        name: input.name,
        tokenHash: sha256(token),
        tokenPrefix: token.slice(0, 12),
        tokenSecret: token,
      },
    });
    res.status(201).json({ token, record: publicToken(stored) });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/users/:userId/tokens/revoke-all", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    await loadUser(userId);
    const revoked = await prisma.extensionApiToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    res.json({ revoked: revoked.count });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch("/users/:userId/tokens/:tokenId", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const tokenId = routeParam(req.params.tokenId);
    const input = renameTokenSchema.parse(req.body);
    await loadToken(userId, tokenId);
    const token = await prisma.extensionApiToken.update({
      where: { id: tokenId },
      data: { name: input.name },
    });
    res.json({ token: publicToken(token) });
  } catch (error) {
    next(error);
  }
});

adminRouter.delete("/users/:userId/tokens/:tokenId", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const tokenId = routeParam(req.params.tokenId);
    await loadToken(userId, tokenId);
    const token = await prisma.extensionApiToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });
    res.json({ token: publicToken(token) });
  } catch (error) {
    next(error);
  }
});

adminRouter.post("/users/:userId/tokens/:tokenId/restore", async (req, res, next) => {
  try {
    const userId = routeParam(req.params.userId);
    const tokenId = routeParam(req.params.tokenId);
    await loadToken(userId, tokenId);
    const token = await prisma.extensionApiToken.update({
      where: { id: tokenId },
      data: { revokedAt: null },
    });
    res.json({ token: publicToken(token) });
  } catch (error) {
    next(error);
  }
});
