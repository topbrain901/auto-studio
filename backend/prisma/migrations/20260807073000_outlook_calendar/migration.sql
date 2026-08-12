-- AlterTable
ALTER TABLE "ScheduleEvent"
ADD COLUMN "isAllDay" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'UTC',
ADD COLUMN "location" TEXT,
ADD COLUMN "outlookEventId" TEXT,
ADD COLUMN "outlookWebLink" TEXT;

-- CreateTable
CREATE TABLE "OutlookConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "microsoftAccountId" TEXT NOT NULL,
    "email" TEXT,
    "displayName" TEXT,
    "accessTokenEncrypted" TEXT NOT NULL,
    "refreshTokenEncrypted" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "scopes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutlookConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScheduleEvent_userId_outlookEventId_key" ON "ScheduleEvent"("userId", "outlookEventId");

-- CreateIndex
CREATE UNIQUE INDEX "OutlookConnection_userId_key" ON "OutlookConnection"("userId");

-- CreateIndex
CREATE INDEX "OutlookConnection_microsoftAccountId_idx" ON "OutlookConnection"("microsoftAccountId");

-- AddForeignKey
ALTER TABLE "OutlookConnection"
ADD CONSTRAINT "OutlookConnection_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
