-- Restore TAILORED as the pre-application state. Existing rows are deliberately
-- left unchanged, so historical APPLIED and later statuses remain intact.
ALTER TYPE "ApplicationStatus" ADD VALUE 'TAILORED' BEFORE 'APPLIED';
