BEGIN;

-- Keep cached offer IDs, order, refresh state, and the same star-based hire
-- price. Resolve a missing star with the pre-retirement mapping just once.
WITH normalized AS (
  SELECT state.id, jsonb_agg(
    CASE WHEN jsonb_typeof(offer) = 'object' THEN
      (offer - 'specialty' - 'speciality' - 'skillLevel') ||
      jsonb_build_object('starLevel',
        CASE
          WHEN offer->>'starLevel' IN ('rookie', 'novice', 'intermediate', 'advanced', 'expert')
            THEN offer->>'starLevel'
          WHEN offer->>'skillLevel' = 'master' THEN 'expert'
          WHEN offer->>'skillLevel' = 'expert' THEN 'advanced'
          WHEN offer->>'skillLevel' = 'intermediate' THEN 'intermediate'
          WHEN offer->>'skillLevel' = 'novice'
            AND CASE WHEN offer->>'experience' ~ '^[0-9]+$'
              THEN (offer->>'experience')::numeric >= 3 ELSE false END
            THEN 'novice'
          ELSE 'rookie'
        END
      )
    ELSE offer END ORDER BY position
  ) AS offers
  FROM staff_marketplace_state AS state
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(state.offers) = 'array' THEN state.offers ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS entries(offer, position)
  WHERE state."staffType" = 'groom'
  GROUP BY state.id
)
UPDATE staff_marketplace_state AS state
SET offers = normalized.offers
FROM normalized
WHERE state.id = normalized.id AND state.offers IS DISTINCT FROM normalized.offers;

ALTER TABLE "grooms" DROP COLUMN "speciality", DROP COLUMN "skillLevel";

COMMIT;
