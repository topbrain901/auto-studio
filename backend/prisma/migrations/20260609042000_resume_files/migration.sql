ALTER TABLE "TailoredResumeEvent"
  ADD COLUMN "resumeFile" BYTEA,
  ADD COLUMN "resumeMimeType" TEXT,
  ADD COLUMN "resumeFileSize" INTEGER,
  ADD COLUMN "resumeStoredAt" TIMESTAMP(3);
