-- Equoria-0coph (Q-DESK-682 B). Correct the Maremmano founder colors per Dot's color audit in one small step away from
-- routine Grey: the Lazio and Umbria purebred registers describe Bay, Black and (mares) Chestnut, and cross studbook
-- approval of Grey is not evidence of routine purebred Grey. The dominant Grey carrier G/g falls 0.08 -> 0.03 (5 points
-- of the breed's starting horses, the cap) and g/g rises 0.92 -> 0.97, so a small share of Grey stays for regional and
-- historical exceptions. Roan, white markings, Extension and Agouti are left as they are (the derived bay-to-black
-- tendency mean depends on the Agouti weights only, so it stays). Data only and idempotent: it sets absolute values,
-- so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "G_Gray": {"g/g": 0.97, "G/g": 0.03}
  }'::jsonb
)
WHERE "name" = 'Maremmano'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
