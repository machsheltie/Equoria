-- Equoria-zdn5o: Rabicano comes out of the Friesian and the Arabo-Friesian. Neither has pure-breed evidence for it, and
-- neither studbook allows white on the body (owner rulings Q-DESK-680 and Q-DESK-760). The Friesian Sporthorse keeps it.
-- Data only; no schema change. No horses row is touched.
-- Only the one value changes, to what the seed files in backend/data/breeds hold. A row that already holds it is skipped,
-- so running this again changes nothing.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set("breedGeneticProfile", '{booleanModifiersPrevalence,rabicano}', '0'::jsonb)
WHERE "name" IN ('Friesian', 'Arabo-Friesian')
  AND jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
  AND "breedGeneticProfile" -> 'booleanModifiersPrevalence' -> 'rabicano' IS DISTINCT FROM '0'::jsonb;

COMMIT;
