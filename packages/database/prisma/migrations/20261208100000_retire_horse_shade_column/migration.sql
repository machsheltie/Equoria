-- Equoria-u7xr5.3, owner ruling 2026-12-03 #2 (.claude/rules/genetics-coat-color.md section 5):
-- Horse.phenotype.shade is the sole stored shade. The standalone horses."shade" column is retired.
--
-- 1. Backfill, so no shade is lost. A usable standalone shade (not NULL, not blank) is
--    copied, exactly as stored, into phenotype.shade, but only where the phenotype has no
--    usable shade of its own (no "shade" key, a value that is not a string, or a blank
--    string). Where both exist, the phenotype's shade wins and is never overwritten.
--    Nothing is derived or renamed.
--    - An object phenotype keeps every other property.
--    - A NULL or JSON-null phenotype becomes {"shade": <value>}.
--    - A phenotype that is not an object (an array or a scalar) is unreadable to every
--      reader and has no valid property to keep. It becomes {"shade": <value>}.
-- 2. Drop the column.

UPDATE "horses"
SET "phenotype" = CASE
    WHEN jsonb_typeof("phenotype") = 'object'
      THEN jsonb_set("phenotype", '{shade}', to_jsonb("shade"), true)
    ELSE jsonb_build_object('shade', "shade")
  END
WHERE "shade" ~ '[^[:space:]]'
  AND NOT COALESCE(
    jsonb_typeof("phenotype") = 'object'
      AND jsonb_typeof("phenotype" -> 'shade') = 'string'
      AND ("phenotype" ->> 'shade') ~ '[^[:space:]]',
    false
  );

ALTER TABLE "horses" DROP COLUMN "shade";
