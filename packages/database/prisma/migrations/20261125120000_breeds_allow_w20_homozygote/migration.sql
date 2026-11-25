-- Owner rulings q394 and q399 (2026-11-20, Stacey): W20/W20 horses live and no
-- breed forbids them. Data only; no schema change.
--
-- 20261123120000 took W20/W20 out of the five breeds' disallowedCombinations,
-- but their allowedAlleles whitelist still listed only W20/w, so inheritance
-- replaced a W20/W20 foal with w/w (Codex review, 2026-11-25). This adds
-- "W20/W20" to allowedAlleles.W_DominantWhite for the same five breeds, after
-- "W20/w", as in backend/data/breeds/*.txt. It carries no allele weight, so
-- random generation is unchanged; only two W20 parents can give it.
--
-- Each row changes only when its list is exactly the old one, so running it
-- again does nothing and a list edited since is left alone.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{allowedAlleles,W_DominantWhite}',
  v.new_list
)
FROM (
  VALUES
    ('American Indian Horse',
     '["w/w", "W4/w", "W20/w"]'::jsonb,
     '["w/w", "W4/w", "W20/w", "W20/W20"]'::jsonb),
    ('American Paint Horse',
     '["w/w", "W4/w", "W10/w", "W20/w"]'::jsonb,
     '["w/w", "W4/w", "W10/w", "W20/w", "W20/W20"]'::jsonb),
    ('American Quarter Horse',
     '["w/w", "W4/w", "W20/w"]'::jsonb,
     '["w/w", "W4/w", "W20/w", "W20/W20"]'::jsonb),
    ('American Saddlebred',
     '["w/w", "W20/w", "W22/w"]'::jsonb,
     '["w/w", "W20/w", "W20/W20", "W22/w"]'::jsonb),
    ('American Warmblood',
     '["w/w", "W4/w", "W20/w", "W22/w"]'::jsonb,
     '["w/w", "W4/w", "W20/w", "W20/W20", "W22/w"]'::jsonb)
) AS v(name, old_list, new_list)
WHERE b."name" = v.name
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND b."breedGeneticProfile" #> '{allowedAlleles,W_DominantWhite}' = v.old_list;

COMMIT;
