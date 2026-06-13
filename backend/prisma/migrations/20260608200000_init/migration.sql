CREATE TYPE "UserRole" AS ENUM ('user', 'admin');

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "displayName" TEXT,
  "role" "UserRole" NOT NULL DEFAULT 'user',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RefreshToken" (
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ExtensionApiToken" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "tokenPrefix" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "lastUsedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExtensionApiToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TailoredResumeEvent" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "jobUrl" TEXT NOT NULL DEFAULT '',
  "jobDescription" TEXT NOT NULL DEFAULT '',
  "companyName" TEXT NOT NULL DEFAULT '',
  "jobTitle" TEXT NOT NULL DEFAULT '',
  "recruiterPhone" TEXT NOT NULL DEFAULT '',
  "resumeFilename" TEXT NOT NULL,
  "downloadId" TEXT,
  "sourceEvent" TEXT NOT NULL,
  "extractedCompanyName" TEXT NOT NULL DEFAULT '',
  "extractedJobTitle" TEXT NOT NULL DEFAULT '',
  "keywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "fromCache" BOOLEAN NOT NULL DEFAULT false,
  "skippedDownload" BOOLEAN NOT NULL DEFAULT false,
  "idempotencyKey" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TailoredResumeEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SavedFilter" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "filters" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SavedFilter_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");
CREATE UNIQUE INDEX "ExtensionApiToken_tokenHash_key" ON "ExtensionApiToken"("tokenHash");
CREATE INDEX "ExtensionApiToken_userId_idx" ON "ExtensionApiToken"("userId");
CREATE INDEX "ExtensionApiToken_tokenPrefix_idx" ON "ExtensionApiToken"("tokenPrefix");
CREATE UNIQUE INDEX "TailoredResumeEvent_userId_idempotencyKey_key" ON "TailoredResumeEvent"("userId", "idempotencyKey");
CREATE INDEX "TailoredResumeEvent_userId_createdAt_idx" ON "TailoredResumeEvent"("userId", "createdAt");
CREATE INDEX "TailoredResumeEvent_companyName_idx" ON "TailoredResumeEvent"("companyName");
CREATE INDEX "TailoredResumeEvent_jobTitle_idx" ON "TailoredResumeEvent"("jobTitle");
CREATE INDEX "TailoredResumeEvent_recruiterPhone_idx" ON "TailoredResumeEvent"("recruiterPhone");
CREATE INDEX "SavedFilter_userId_idx" ON "SavedFilter"("userId");

CREATE INDEX "TailoredResumeEvent_search_idx" ON "TailoredResumeEvent" USING GIN (
  to_tsvector(
    'english',
    coalesce("companyName", '') || ' ' ||
    coalesce("jobTitle", '') || ' ' ||
    coalesce("jobDescription", '') || ' ' ||
    coalesce("recruiterPhone", '') || ' ' ||
    coalesce("resumeFilename", '') || ' ' ||
    coalesce("extractedCompanyName", '') || ' ' ||
    coalesce("extractedJobTitle", '')
  )
);

ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExtensionApiToken" ADD CONSTRAINT "ExtensionApiToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TailoredResumeEvent" ADD CONSTRAINT "TailoredResumeEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedFilter" ADD CONSTRAINT "SavedFilter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
