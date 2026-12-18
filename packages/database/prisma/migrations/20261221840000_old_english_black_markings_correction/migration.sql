-- Equoria-9yhal (Dot color audit 2026-12-12, Q-DESK-947 A). Dot's sources (the 1896 horse manual) name a blaze and
-- variable white on the legs as the old black draft horse's marks, which the game's 5% blaze and small leg marks do not
-- show, so raise the Old English Black's white markings one small step for every horse of the breed. Face: blaze
-- 0.05 -> 0.10, taken from none 0.55 -> 0.50; star, strip and snip stay. Legs: the per-leg chance of any marking rises
-- 0.25 -> 0.30; the type mix and the cap of four marked legs stay. Colors and every other key are left as they are.
-- Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.5, "star": 0.2, "strip": 0.12, "blaze": 0.1, "snip": 0.08},
    "legsGeneralProbability": 0.3
  }'::jsonb
)
WHERE "name" = 'Old English Black'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
