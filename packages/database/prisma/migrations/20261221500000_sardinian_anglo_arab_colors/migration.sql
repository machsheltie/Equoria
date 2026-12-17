-- Equoria-u2fyk (Q-DESK-682 B). Lower the Sardinian Anglo-Arab's Black one small step per Dot's color audit. The Sardinian
-- government breed standard and MASAF name Bay, Chestnut and the less frequent Grey, and no Black. Black (E-positive with a/a)
-- falls from 14 to 9.1 points before Grey (4.9 points, within the 5-point cap): a/a 0.20 -> 0.13. The 0.07 goes to the agouti
-- A/a pool and keeps the ruled 0.8 : 0.2 split of Q-DESK-672 (seal brown is one fifth of those A copies): A/a 0.36 -> 0.416 and
-- At/a 0.09 -> 0.104. Chestnut (e/e 0.30), Grey (G/g 0.15), A/A, A/At, At/At, every shade table, markings and every other key
-- are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep
-- their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "A_Agouti": {"a/a": 0.13, "A/a": 0.416, "A/A": 0.224, "A/At": 0.112, "At/At": 0.014, "At/a": 0.104}
  }'::jsonb
)
WHERE "name" = 'Sardinian Anglo-Arab'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
