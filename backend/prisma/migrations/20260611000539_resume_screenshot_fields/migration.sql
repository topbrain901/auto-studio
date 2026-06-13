-- AlterTable
ALTER TABLE "TailoredResumeEvent" ADD COLUMN     "resumeScreenshot" BYTEA,
ADD COLUMN     "resumeScreenshotMime" TEXT,
ADD COLUMN     "resumeScreenshotSize" INTEGER;
