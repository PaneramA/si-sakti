ALTER TABLE "RphTemplate" ADD COLUMN "archivedAt" TIMESTAMP(3);

-- Normalize known legacy choices (including the original seed). Preserve
-- unrecognized historical prose until a user explicitly edits its checklist.
CREATE FUNCTION pg_temp.canonical_rph_techniques(value TEXT) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
  tokens TEXT[];
  choices TEXT[] := ARRAY['Observasi', 'Catatan anekdot', 'Hasil karya', 'Unjuk kerja'];
BEGIN
  SELECT array_agg(token) INTO tokens FROM (
    SELECT regexp_replace(trim(part), '\s+', ' ', 'g') AS token
    FROM regexp_split_to_table(replace(lower(value), '.', ''), '[,;\n]|\s+dan\s+') AS part
  ) normalized WHERE token <> '';
  IF EXISTS (SELECT 1 FROM unnest(tokens) token WHERE token NOT IN
    ('observasi', 'catatan anekdot', 'hasil karya', 'unjuk kerja')) THEN
    RETURN value;
  END IF;
  RETURN coalesce((SELECT string_agg(choice, ', ' ORDER BY position)
    FROM unnest(choices) WITH ORDINALITY AS item(choice, position)
    WHERE lower(choice) = ANY(tokens)), '');
END;
$$;

UPDATE "RphTemplate" SET "assessmentTechniques" = pg_temp.canonical_rph_techniques("assessmentTechniques");
UPDATE "RphPlan" SET "assessmentTechniques" = pg_temp.canonical_rph_techniques("assessmentTechniques");
DROP FUNCTION pg_temp.canonical_rph_techniques(TEXT);
