ALTER TABLE "TailoredResumeEvent"
ALTER COLUMN "status" SET DEFAULT 'TAILORED';

-- Make room at the front without disturbing the relative order of existing
-- built-in or custom stages.
WITH "usersMissingTailored" AS (
  SELECT u."id"
  FROM "User" AS u
  WHERE NOT EXISTS (
    SELECT 1
    FROM "ProgressStage" AS existing
    WHERE existing."userId" = u."id"
      AND existing."status" = 'TAILORED'
  )
)
UPDATE "ProgressStage" AS stage
SET
  "position" = stage."position" + 1,
  "updatedAt" = CURRENT_TIMESTAMP
FROM "usersMissingTailored" AS missing
WHERE stage."userId" = missing."id";

INSERT INTO "ProgressStage" (
  "id",
  "userId",
  "name",
  "status",
  "position",
  "isSystem",
  "createdAt",
  "updatedAt"
)
SELECT
  'progress-stage:' || u."id" || ':TAILORED',
  u."id",
  'Tailored',
  'TAILORED'::"ApplicationStatus",
  0,
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "User" AS u
WHERE NOT EXISTS (
  SELECT 1
  FROM "ProgressStage" AS existing
  WHERE existing."userId" = u."id"
    AND existing."status" = 'TAILORED'
);
