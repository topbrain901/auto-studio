-- Enforce one saved JD per real URL for each user.
-- Blank legacy URLs are ignored; the API now rejects blank/invalid jobUrl on save.
CREATE UNIQUE INDEX IF NOT EXISTS "TailoredResumeEvent_userId_jobUrl_unique"
ON "TailoredResumeEvent" ("userId", "jobUrl")
WHERE "jobUrl" <> '';
