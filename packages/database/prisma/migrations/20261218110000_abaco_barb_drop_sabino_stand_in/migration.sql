-- Equoria-oodgh (fix round): Abaco Barb drops the Sabino 1 stand-in. Data only; no schema change.
--
-- The bead's "Splash White 32%" group was carried by Sabino 1 (SB1/n 0.32), a different gene standing in
-- for the one named; Dot's audit (Equoria-7r4v7) recorded it as a game stand-in, not the demonstrated Abaco
-- mechanism. Owner rulings: Q-DESK-684 (no look-alike stand-in pattern) and Q-DESK-665 A (splash white only
-- where the breed really carries it). No pure-breed splash white carrier rate is known (Q-DESK-683 sent
-- white-marking gene rates to Dot, tracked in Equoria-7r4v7), so none is invented: SB1_Sabino1 goes back to
-- its none default (n/n only). SW_SplashWhite stays n/n. The pinto share waits on Dot's research. No other
-- weight moves (Rn/rn 0.1618, E and A loci, the chestnut and roan changes of Equoria-7r4v7 all stay).
--
-- Narrow merge: only the SB1_Sabino1 keys of allowedAlleles and alleleWeights are written. It sets absolute
-- values and its guard skips a row that already holds them, so running it again changes nothing. Existing
-- horses keep their coats; only the breed profile, used for new horses, changes. No horses row is touched.
-- The seed file is backend/data/breeds/Abaco Barb.txt.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    b."breedGeneticProfile",
    '{allowedAlleles}',
    COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || '{"SB1_Sabino1":["n/n"]}'::jsonb
  ),
  '{alleleWeights}',
  COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || '{"SB1_Sabino1":{"n/n":1.0}}'::jsonb
)
WHERE b."name" = 'Abaco Barb'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,SB1_Sabino1}' IS DISTINCT FROM '["n/n"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,SB1_Sabino1}' IS DISTINCT FROM '{"n/n":1.0}'::jsonb
  );

COMMIT;
