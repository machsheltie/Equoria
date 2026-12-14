-- Equoria-jubgm follow-up. Owner ruling Q-DESK-712 B (2026-12-14): the whole Pindos Pony breed is gaited with
-- an Amble (giving up Endurance as the default); like every gait, each horse's amble varies around the mean.
-- Sets ratingProfiles.gaits.gaiting {mean 80, stdDev 9}, isGaitedBreed true and gaitedGaitRegistry ["Amble"]
-- (the canonical gait), and the default discipline Gaited, exactly as backend/data/breeds/Pindos Pony.txt.
-- Nothing else in the profile is touched. Data only and idempotent: it sets absolute values.
UPDATE "breeds"
SET "defaultTrait" = 'Gaited',
    "breedGeneticProfile" = jsonb_set(
      jsonb_set(
        jsonb_set(
          "breedGeneticProfile",
          '{ratingProfiles,gaits,gaiting}',
          '{"mean": 80, "stdDev": 9}'::jsonb
        ),
        '{ratingProfiles,isGaitedBreed}',
        'true'::jsonb
      ),
      '{ratingProfiles,gaitedGaitRegistry}',
      '["Amble"]'::jsonb
    )
WHERE "name" = 'Pindos Pony'
  AND jsonb_typeof("breedGeneticProfile" -> 'ratingProfiles' -> 'gaits') = 'object';
