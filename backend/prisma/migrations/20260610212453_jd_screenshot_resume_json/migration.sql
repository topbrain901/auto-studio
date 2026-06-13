-- AlterTable
ALTER TABLE "TailoredResumeEvent" ADD COLUMN     "resumeJson" JSONB,
ADD COLUMN     "screenshot" BYTEA,
ADD COLUMN     "screenshotMime" TEXT,
ADD COLUMN     "screenshotSize" INTEGER;
