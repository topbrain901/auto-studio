-- Preserve the local calendar table while giving it a provider-neutral name.
DROP INDEX IF EXISTS "ScheduleEvent_userId_outlookEventId_key";
DROP INDEX IF EXISTS "ScheduleEvent_userId_startAt_idx";
DROP INDEX IF EXISTS "ScheduleEvent_eventId_startAt_idx";

ALTER TABLE "ScheduleEvent" RENAME TO "ApplicationEvent";
ALTER TABLE "ApplicationEvent" RENAME COLUMN "eventId" TO "applicationId";
ALTER TABLE "ApplicationEvent" RENAME CONSTRAINT "ScheduleEvent_pkey" TO "ApplicationEvent_pkey";
ALTER TABLE "ApplicationEvent" RENAME CONSTRAINT "ScheduleEvent_userId_fkey" TO "ApplicationEvent_userId_fkey";
ALTER TABLE "ApplicationEvent" RENAME CONSTRAINT "ScheduleEvent_eventId_fkey" TO "ApplicationEvent_applicationId_fkey";

ALTER TABLE "ApplicationEvent"
ADD COLUMN "roundType" "InterviewRoundType" NOT NULL DEFAULT 'OTHER',
ADD COLUMN "outcome" "InterviewOutcome" NOT NULL DEFAULT 'PENDING';

UPDATE "ApplicationEvent"
SET "roundType" = CASE
  WHEN upper("type") LIKE '%SCREEN%' THEN 'SCREENING'::"InterviewRoundType"
  WHEN upper("type") LIKE '%HR%' OR upper("type") LIKE '%RECRUITER%' THEN 'HR'::"InterviewRoundType"
  WHEN upper("type") LIKE '%TECH%' OR upper("type") LIKE '%CODING%' THEN 'TECHNICAL'::"InterviewRoundType"
  WHEN upper("type") LIKE '%FINAL%' THEN 'FINAL'::"InterviewRoundType"
  ELSE 'OTHER'::"InterviewRoundType"
END;

-- Convert every historical interview round to the same event source used by
-- Calendar and Progress. Legacy unscheduled rounds use their creation time so
-- they remain visible and editable on the calendar.
INSERT INTO "ApplicationEvent" (
  "id",
  "userId",
  "applicationId",
  "title",
  "type",
  "roundType",
  "outcome",
  "startAt",
  "endAt",
  "isAllDay",
  "timeZone",
  "location",
  "notes",
  "createdAt",
  "updatedAt"
)
SELECT
  rounds."id",
  applications."userId",
  rounds."eventId",
  CASE rounds."roundType"
    WHEN 'SCREENING' THEN 'Screening interview'
    WHEN 'HR' THEN 'HR call'
    WHEN 'TECHNICAL' THEN 'Technical interview'
    WHEN 'FINAL' THEN 'Final interview'
    ELSE 'Application event'
  END,
  rounds."roundType"::text,
  rounds."roundType",
  rounds."outcome",
  COALESCE(rounds."scheduledAt", rounds."createdAt"),
  NULL,
  false,
  'UTC',
  NULL,
  rounds."notes",
  rounds."createdAt",
  rounds."updatedAt"
FROM "InterviewRound" AS rounds
JOIN "TailoredResumeEvent" AS applications ON applications."id" = rounds."eventId"
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "ApplicationEvent"
DROP COLUMN "type",
DROP COLUMN "outlookEventId",
DROP COLUMN "outlookWebLink";

DROP TABLE "InterviewRound";
DROP TABLE "OutlookConnection";

DELETE FROM "AppSecret"
WHERE "key" IN (
  'OUTLOOK_CLIENT_ID',
  'OUTLOOK_CLIENT_SECRET',
  'OUTLOOK_TENANT_ID',
  'OUTLOOK_REDIRECT_URI',
  'OUTLOOK_TOKEN_ENCRYPTION_KEY'
);

CREATE INDEX "ApplicationEvent_userId_startAt_idx" ON "ApplicationEvent"("userId", "startAt");
CREATE INDEX "ApplicationEvent_applicationId_startAt_idx" ON "ApplicationEvent"("applicationId", "startAt");

-- Every application belongs on the progress board. Preserve existing custom
-- placements and add only records that were previously omitted.
INSERT INTO "ProgressBoardItem" (
  "id",
  "userId",
  "eventId",
  "stageId",
  "position",
  "createdAt",
  "updatedAt"
)
SELECT
  'progress-item:' || applications."id",
  applications."userId",
  applications."id",
  stages."id",
  COALESCE(existing."nextPosition", 0)
    + ROW_NUMBER() OVER (PARTITION BY stages."id" ORDER BY applications."createdAt", applications."id") - 1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "TailoredResumeEvent" AS applications
JOIN "ProgressStage" AS stages
  ON stages."userId" = applications."userId"
  AND stages."status" = applications."status"
LEFT JOIN LATERAL (
  SELECT COALESCE(MAX(items."position") + 1, 0) AS "nextPosition"
  FROM "ProgressBoardItem" AS items
  WHERE items."stageId" = stages."id"
) AS existing ON true
WHERE NOT EXISTS (
  SELECT 1
  FROM "ProgressBoardItem" AS item
  WHERE item."eventId" = applications."id"
);
