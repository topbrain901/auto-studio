import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config.js";
import { hmacSha256, randomToken } from "../utils/crypto.js";
import { prisma } from "../db.js";
import { getJwtAccessSecret, getJwtRefreshSecret } from "./secrets.js";

export type JwtUser = {
  sub: string;
  email: string;
  role: "user" | "admin";
};

export async function signAccessToken(user: JwtUser) {
  return jwt.sign(user, await getJwtAccessSecret(), {
    expiresIn: env.ACCESS_TOKEN_TTL,
  } as SignOptions);
}

export async function verifyAccessToken(token: string) {
  return jwt.verify(token, await getJwtAccessSecret()) as JwtUser;
}

async function hashRefreshToken(token: string) {
  return hmacSha256(token, await getJwtRefreshSecret());
}

export async function issueRefreshToken(userId: string) {
  const token = randomToken("rrf");
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: await hashRefreshToken(token),
      expiresAt,
    },
  });
  return { token, expiresAt };
}

export async function rotateRefreshToken(token: string) {
  const tokenHash = await hashRefreshToken(token);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) return null;

  await prisma.refreshToken.update({
    where: { id: stored.id },
    data: { revokedAt: new Date() },
  });

  const refresh = await issueRefreshToken(stored.userId);
  const accessToken = await signAccessToken({
    sub: stored.user.id,
    email: stored.user.email,
    role: stored.user.role,
  });

  return { accessToken, refreshToken: refresh.token, refreshExpiresAt: refresh.expiresAt, user: stored.user };
}

export async function revokeRefreshToken(token: string) {
  if (!token) return;
  await prisma.refreshToken.updateMany({
    where: { tokenHash: await hashRefreshToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeUserSessions(userId: string, exceptRawToken = "") {
  const exceptHash = exceptRawToken ? await hashRefreshToken(exceptRawToken) : "";
  return prisma.refreshToken.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptHash ? { tokenHash: { not: exceptHash } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}
