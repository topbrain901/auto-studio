-- AlterTable
ALTER TABLE "ApplicationEvent"
ADD COLUMN "googleCalendarId" TEXT,
ADD COLUMN "googleEventId" TEXT,
ADD COLUMN "googleHtmlLink" TEXT;

-- CreateTable
CREATE TABLE "GoogleConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "googleAccountId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "accessTokenEncrypted" TEXT NOT NULL,
    "refreshTokenEncrypted" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "scopes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleCalendarSource" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "googleCalendarId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "backgroundColor" TEXT NOT NULL DEFAULT '#039be5',
    "foregroundColor" TEXT NOT NULL DEFAULT '#ffffff',
    "selected" BOOLEAN NOT NULL DEFAULT true,
    "primaryCalendar" BOOLEAN NOT NULL DEFAULT false,
    "accessRole" TEXT NOT NULL DEFAULT 'reader',

    CONSTRAINT "GoogleCalendarSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleCalendarEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "googleEventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "location" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),
    "isAllDay" BOOLEAN NOT NULL DEFAULT false,
    "timeZone" TEXT NOT NULL DEFAULT 'UTC',
    "htmlLink" TEXT,
    "applicationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleCalendarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationEvent_userId_googleEventId_key" ON "ApplicationEvent"("userId", "googleEventId");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleConnection_userId_key" ON "GoogleConnection"("userId");

-- CreateIndex
CREATE INDEX "GoogleConnection_googleAccountId_idx" ON "GoogleConnection"("googleAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleCalendarSource_connectionId_googleCalendarId_key" ON "GoogleCalendarSource"("connectionId", "googleCalendarId");

-- CreateIndex
CREATE INDEX "GoogleCalendarEvent_userId_startAt_idx" ON "GoogleCalendarEvent"("userId", "startAt");

-- CreateIndex
CREATE INDEX "GoogleCalendarEvent_applicationId_idx" ON "GoogleCalendarEvent"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleCalendarEvent_sourceId_googleEventId_key" ON "GoogleCalendarEvent"("sourceId", "googleEventId");

-- AddForeignKey
ALTER TABLE "GoogleConnection"
ADD CONSTRAINT "GoogleConnection_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarSource"
ADD CONSTRAINT "GoogleCalendarSource_connectionId_fkey"
FOREIGN KEY ("connectionId") REFERENCES "GoogleConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarEvent"
ADD CONSTRAINT "GoogleCalendarEvent_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarEvent"
ADD CONSTRAINT "GoogleCalendarEvent_sourceId_fkey"
FOREIGN KEY ("sourceId") REFERENCES "GoogleCalendarSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarEvent"
ADD CONSTRAINT "GoogleCalendarEvent_applicationId_fkey"
FOREIGN KEY ("applicationId") REFERENCES "TailoredResumeEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
