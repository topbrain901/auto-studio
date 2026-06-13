import crypto from "node:crypto";
import { env } from "../config.js";
import { prisma } from "../db.js";

const ACCESS_SECRET_KEY = "JWT_ACCESS_SECRET";
const REFRESH_SECRET_KEY = "JWT_REFRESH_SECRET";
const secretCache = new Map<string, string>();

function generateSecret() {
  return crypto.randomBytes(48).toString("base64url");
}

async function getOrCreateSecret(key: string, envFallback?: string) {
  const cached = secretCache.get(key);
  if (cached) return cached;

  const existing = await prisma.appSecret.findUnique({ where: { key } });
  if (existing?.value) {
    secretCache.set(key, existing.value);
    return existing.value;
  }

  const value = envFallback && envFallback.length >= 16 ? envFallback : generateSecret();
  const stored = await prisma.appSecret.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
  secretCache.set(key, stored.value);
  return stored.value;
}

export function clearSecretCache() {
  secretCache.clear();
}

export async function getJwtAccessSecret() {
  return getOrCreateSecret(ACCESS_SECRET_KEY, env.JWT_ACCESS_SECRET);
}

export async function getJwtRefreshSecret() {
  return getOrCreateSecret(REFRESH_SECRET_KEY, env.JWT_REFRESH_SECRET);
}

export async function rotateJwtSecret(key: "access" | "refresh") {
  const dbKey = key === "access" ? ACCESS_SECRET_KEY : REFRESH_SECRET_KEY;
  const value = generateSecret();
  await prisma.appSecret.upsert({
    where: { key: dbKey },
    create: { key: dbKey, value },
    update: { value },
  });
  secretCache.set(dbKey, value);
  return { key: dbKey, updatedAt: new Date().toISOString() };
}
