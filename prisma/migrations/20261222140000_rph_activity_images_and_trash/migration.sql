-- 1. Add 30-day Trash tracking fields on RphPlan
ALTER TABLE "RphPlan"
  ADD COLUMN "trashedAt" TIMESTAMP(3),
  ADD COLUMN "previousStatus" "RphPlanStatus";

CREATE INDEX "RphPlan_schoolId_trashedAt_idx" ON "RphPlan"("schoolId", "trashedAt");

-- 2. Track per-row Kegiatan inti attachments distinctly from bottom attachment list
ALTER TABLE "RphAttachment"
  ADD COLUMN "inlineActivity" BOOLEAN NOT NULL DEFAULT false;

-- 3. Move legacy ARCHIVED plans out of active lists into Tempat Sampah
UPDATE "RphPlan"
SET "trashedAt" = COALESCE("updatedAt", CURRENT_TIMESTAMP),
    "previousStatus" = 'READY',
    "status" = 'READY'
WHERE "status" = 'ARCHIVED';
