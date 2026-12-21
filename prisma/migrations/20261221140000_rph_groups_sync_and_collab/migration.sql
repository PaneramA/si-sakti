-- 1. Drop unique constraint/index blocking multi-teacher RPH on same group, date, and session
DROP INDEX IF EXISTS "RphPlan_schoolId_learningGroupId_date_session_key";

-- 2. Add non-unique composite lookup index for group + date filtering
CREATE INDEX IF NOT EXISTS "RphPlan_schoolId_learningGroupId_date_idx"
  ON "RphPlan"("schoolId", "learningGroupId", "date");

-- 3. Link unlinked SchoolClass rows to existing matching LearningGroup by case-insensitive trimmed name
UPDATE "SchoolClass" AS sc
SET "learningGroupId" = lg."id",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "LearningGroup" AS lg
WHERE sc."learningGroupId" IS NULL
  AND sc."schoolId" = lg."schoolId"
  AND LOWER(BTRIM(sc."name")) = LOWER(BTRIM(lg."name"));

-- 4. Insert deduplicated LearningGroup rows for remaining unlinked SchoolClass rows
INSERT INTO "LearningGroup" ("id", "schoolId", "name", "ageBand", "createdAt", "updatedAt")
SELECT
  'lg_' || md5(sc."schoolId" || ':' || LOWER(BTRIM(sc."name"))),
  sc."schoolId",
  BTRIM(MIN(sc."name")),
  BTRIM(MIN(sc."ageBand")),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "SchoolClass" AS sc
WHERE sc."learningGroupId" IS NULL
GROUP BY sc."schoolId", LOWER(BTRIM(sc."name"))
ON CONFLICT DO NOTHING;

-- 5. Attach newly created LearningGroup rows back to remaining unlinked SchoolClass rows
UPDATE "SchoolClass" AS sc
SET "learningGroupId" = lg."id",
    "updatedAt" = CURRENT_TIMESTAMP
FROM "LearningGroup" AS lg
WHERE sc."learningGroupId" IS NULL
  AND sc."schoolId" = lg."schoolId"
  AND LOWER(BTRIM(sc."name")) = LOWER(BTRIM(lg."name"));
