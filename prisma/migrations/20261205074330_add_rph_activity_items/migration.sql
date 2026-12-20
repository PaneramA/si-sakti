-- AlterTable
ALTER TABLE "RphPlan" ADD COLUMN     "closingItems" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "mainActivityItems" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "openingItems" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "RphTemplate" ADD COLUMN     "closingItems" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "mainActivityItems" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "openingItems" JSONB NOT NULL DEFAULT '[]';

-- Backfill existing plain-text activity columns into structured JSON items
CREATE FUNCTION pg_temp.parse_rph_activity_items(raw_text TEXT)
RETURNS JSONB
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN btrim(line) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]\s*(—|-|\|)\s*.+$' THEN
            jsonb_build_object(
              'time', substr(btrim(line), 1, 5),
              'activity', btrim(regexp_replace(btrim(line), '^([01][0-9]|2[0-3]):[0-5][0-9]\s*(—|-|\|)\s*', ''))
            )
          ELSE
            jsonb_build_object(
              'time', '',
              'activity', btrim(line)
            )
        END
        ORDER BY ord
      )
      FROM regexp_split_to_table(regexp_replace(COALESCE(raw_text, ''), E'\r\n', E'\n', 'g'), E'\n') WITH ORDINALITY AS t(line, ord)
      WHERE btrim(line) <> ''
    ),
    '[]'::jsonb
  );
$$;

UPDATE "RphPlan"
SET
  "openingItems" = pg_temp.parse_rph_activity_items("opening"),
  "mainActivityItems" = pg_temp.parse_rph_activity_items("mainActivities"),
  "closingItems" = pg_temp.parse_rph_activity_items("closing");

UPDATE "RphTemplate"
SET
  "openingItems" = pg_temp.parse_rph_activity_items("opening"),
  "mainActivityItems" = pg_temp.parse_rph_activity_items("mainActivities"),
  "closingItems" = pg_temp.parse_rph_activity_items("closing");
