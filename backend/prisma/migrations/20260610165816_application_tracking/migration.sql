-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('TAILORED', 'APPLIED', 'SCREENING', 'HR_CALL', 'TECHNICAL', 'FINAL', 'OFFER', 'REJECTED', 'GHOSTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "InterviewRoundType" AS ENUM ('SCREENING', 'HR', 'TECHNICAL', 'FINAL', 'OTHER');

-- CreateEnum
CREATE TYPE "InterviewOutcome" AS ENUM ('PENDING', 'PASSED', 'FAILED', 'CANCELLED');

-- AlterTable
ALTER TABLE "TailoredResumeEvent" ADD COLUMN     "appliedAt" TIMESTAMP(3),
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "recruiterEmail" TEXT,
ADD COLUMN     "recruiterName" TEXT,
ADD COLUMN     "status" "ApplicationStatus" NOT NULL DEFAULT 'TAILORED',
ADD COLUMN     "statusUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "InterviewRound" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "roundType" "InterviewRoundType" NOT NULL,
    "scheduledAt" TIMESTAMP(3),
    "outcome" "InterviewOutcome" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InterviewRound_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InterviewRound_eventId_idx" ON "InterviewRound"("eventId");

-- CreateIndex
CREATE INDEX "TailoredResumeEvent_userId_status_idx" ON "TailoredResumeEvent"("userId", "status");

-- AddForeignKey
ALTER TABLE "InterviewRound" ADD CONSTRAINT "InterviewRound_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "TailoredResumeEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
