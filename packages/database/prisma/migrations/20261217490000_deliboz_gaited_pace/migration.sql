-- Equoria-rfoye follow-up. Owner ruling Q-DESK-671 B (2026-12-14): the Deliboz becomes a gaited breed with
-- Pace around 78 and the Gaited discipline; like every gait, each horse's pace varies around the mean.
-- Sets ratingProfiles.gaits.gaiting {mean 78, stdDev 9}, isGaitedBreed true and gaitedGaitRegistry ["Pace"]
-- (the canonical gait), and the default discipline Gaited, exactly as backend/data/breeds/Deliboz.txt.
-- Nothing else in the profile is touched. Data only and idempotent: it sets absolute values.
UPDATE "breeds"
SET "defaultTrait" = 'Gaited',
    "breedGeneticProfile" = jsonb_set(
      jsonb_set(
        jsonb_set(
          "breedGeneticProfile",
          '{ratingProfiles,gaits,gaiting}',
          '{"mean": 78, "stdDev": 9}'::jsonb
        ),
        '{ratingProfiles,isGaitedBreed}',
        'true'::jsonb
      ),
      '{ratingProfiles,gaitedGaitRegistry}',
      '["Pace"]'::jsonb
    )
WHERE "name" = 'Deliboz'
  AND jsonb_typeof("breedGeneticProfile" -> 'ratingProfiles' -> 'gaits') = 'object';
