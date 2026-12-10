import { Router, type CookieOptions } from "express";
import { loginSchema, registerSchema, updateInterviewPromptSchema } from "@rorex/shared";
import { prisma } from "../db.js";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { issueRefreshToken, revokeRefreshToken, rotateRefreshToken, signAccessToken } from "../auth/jwt.js";
import { requireAuth } from "../auth/middleware.js";
import { ensureBuiltInProgressStages } from "../utils/progressBoard.js";
import { resolveWritableProfileId } from "../utils/profileScope.js";

export const REFRESH_COOKIE = "rorex_refresh";

export function refreshCookieOptions(isProduction = process.env.NODE_ENV === "production"): CookieOptions {
  return {
    httpOnly: true,
    sameSite: isProduction ? "none" : "lax",
    secure: isProduction,
    path: "/",
  };
}

function publicUser(user: {
  id: string;
  email: string;
  displayName: string | null;
  interviewPrompt: string;
  role: "user" | "admin";
}) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    interviewPrompt: user.interviewPrompt,
    role: user.role,
  };
}

function setRefreshCookie(res: import("express").Response, token: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE, token, {
    ...refreshCookieOptions(),
    expires: expiresAt,
  });
}

export const authRouter = Router();

authRouter.post("/register", async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) {
      res.status(409).json({ error: "Email is already registered." });
      return;
    }

    const userCount = await prisma.user.count();
    const user = await prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash: await hashPassword(input.password),
        displayName: input.displayName,
        role: userCount === 0 ? "admin" : "user",
      },
    });
    await ensureBuiltInProgressStages(user.id);
    const refresh = await issueRefreshToken(user.id);
    const accessToken = await signAccessToken({ sub: user.id, email: user.email, role: user.role });
    setRefreshCookie(res, refresh.token, refresh.expiresAt);
    res.status(201).json({ accessToken, user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const refresh = await issueRefreshToken(user.id);
    const accessToken = await signAccessToken({ sub: user.id, email: user.email, role: user.role });
    setRefreshCookie(res, refresh.token, refresh.expiresAt);
    res.json({ accessToken, user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/refresh", async (req, res, next) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE] || "";
    const rotated = await rotateRefreshToken(token);
    if (!rotated) {
      res.status(401).json({ error: "Refresh session expired." });
      return;
    }

    setRefreshCookie(res, rotated.refreshToken, rotated.refreshExpiresAt);
    res.json({ accessToken: rotated.accessToken, user: publicUser(rotated.user) });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/logout", async (req, res, next) => {
  try {
    await revokeRefreshToken(req.cookies?.[REFRESH_COOKIE] || "");
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

authRouter.patch("/interview-prompt", requireAuth, async (req, res, next) => {
  try {
    const input = updateInterviewPromptSchema.parse(req.body);
    const ownerId = await resolveWritableProfileId(req.user!, input.profileId);
    const user = await prisma.user.update({
      where: { id: ownerId },
      data: { interviewPrompt: input.interviewPrompt },
    });
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});
