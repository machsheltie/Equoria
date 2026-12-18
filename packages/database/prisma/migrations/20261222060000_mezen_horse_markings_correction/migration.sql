-- Equoria-i7d8g (Q-DESK-783 A). Lower the Mezen horse's large face white one small step per Dot's color audit: breeders avoid
-- large white face markings and allow forehead stars. The strip falls 0.12 -> 0.07 and the 5 points go to no face white
-- 0.55 -> 0.60 (star 0.20, blaze 0.05 and snip 0.08 stay). The per-leg chance, leg type weights, the four-leg cap and every
-- coat color weight are not changed. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing
-- horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.07, "blaze": 0.05, "snip": 0.08}
  }'::jsonb
)
WHERE "name" = 'Mezen horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
