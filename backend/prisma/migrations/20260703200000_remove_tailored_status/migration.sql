-- Drop the TAILORED status: default applications to APPLIED and migrate any
-- existing TAILORED rows to APPLIED, then remove TAILORED from the enum.

-- Move existing rows off the value being removed.
ALTER TABLE "TailoredResumeEvent" ALTER COLUMN "status" DROP DEFAULT;
UPDATE "TailoredResumeEvent" SET "status" = 'APPLIED' WHERE "status" = 'TAILORED';

-- Recreate the enum without TAILORED (Postgres can't drop an enum value in place).
ALTER TYPE "ApplicationStatus" RENAME TO "ApplicationStatus_old";
CREATE TYPE "ApplicationStatus" AS ENUM ('APPLIED', 'SCREENING', 'HR_CALL', 'TECHNICAL', 'FINAL', 'OFFER', 'REJECTED', 'GHOSTED', 'WITHDRAWN');
ALTER TABLE "TailoredResumeEvent"
  ALTER COLUMN "status" TYPE "ApplicationStatus"
  USING ("status"::text::"ApplicationStatus");
ALTER TABLE "TailoredResumeEvent" ALTER COLUMN "status" SET DEFAULT 'APPLIED';
DROP TYPE "ApplicationStatus_old";
