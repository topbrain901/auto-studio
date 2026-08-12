-- CreateTable
CREATE TABLE "ProgressStage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ApplicationStatus",
    "position" INTEGER NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgressStage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProgressStage_system_status_check"
      CHECK (("isSystem" = true AND "status" IS NOT NULL) OR ("isSystem" = false AND "status" IS NULL))
);

-- CreateTable
CREATE TABLE "ProgressBoardItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgressBoardItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduleEvent_pkey" PRIMARY KEY ("id")
);

-- Seed the protected stages for users that already exist.
INSERT INTO "ProgressStage" ("id", "userId", "name", "status", "position", "isSystem", "createdAt", "updatedAt")
SELECT
    'progress-stage:' || u."id" || ':' || stages.status,
    u."id",
    stages.name,
    stages.status::"ApplicationStatus",
    stages.position,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "User" AS u
CROSS JOIN (
    VALUES
      ('APPLIED', 0, 'Applied'),
      ('SCREENING', 1, 'Screening'),
      ('HR_CALL', 2, 'HR Call'),
      ('TECHNICAL', 3, 'Technical'),
      ('FINAL', 4, 'Final'),
      ('OFFER', 5, 'Offer'),
      ('REJECTED', 6, 'Rejected'),
      ('GHOSTED', 7, 'Ghosted'),
      ('WITHDRAWN', 8, 'Withdrawn')
) AS stages(status, position, name);

-- CreateIndex
CREATE UNIQUE INDEX "ProgressStage_userId_status_key" ON "ProgressStage"("userId", "status");

-- CreateIndex
CREATE INDEX "ProgressStage_userId_position_idx" ON "ProgressStage"("userId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ProgressBoardItem_eventId_key" ON "ProgressBoardItem"("eventId");

-- CreateIndex
CREATE INDEX "ProgressBoardItem_userId_stageId_position_idx" ON "ProgressBoardItem"("userId", "stageId", "position");

-- CreateIndex
CREATE INDEX "ScheduleEvent_userId_startAt_idx" ON "ScheduleEvent"("userId", "startAt");

-- CreateIndex
CREATE INDEX "ScheduleEvent_eventId_startAt_idx" ON "ScheduleEvent"("eventId", "startAt");

-- AddForeignKey
ALTER TABLE "ProgressStage" ADD CONSTRAINT "ProgressStage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressBoardItem" ADD CONSTRAINT "ProgressBoardItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressBoardItem" ADD CONSTRAINT "ProgressBoardItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "TailoredResumeEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressBoardItem" ADD CONSTRAINT "ProgressBoardItem_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "ProgressStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleEvent" ADD CONSTRAINT "ScheduleEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "TailoredResumeEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
