BEGIN;

-- The old quote compared Number(experience) with 3. Handle ordinary decimal
-- and scientific notation at the same precision. Malformed or out-of-range
-- experience must fall back to Rookie without aborting the migration.
CREATE FUNCTION pg_temp.groom_offer_has_novice_experience(experience text)
RETURNS boolean
LANGUAGE plpgsql
STRICT
AS $$
DECLARE
  -- ECMAScript whitespace and line terminators accepted around numeric strings.
  trimmed text := btrim(experience,
    U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
BEGIN
  IF trimmed !~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' THEN
    RETURN false;
  END IF;
  RETURN trimmed::double precision >= 3;
EXCEPTION WHEN numeric_value_out_of_range OR invalid_text_representation THEN
  RETURN false;
END;
$$;

-- Keep cached offer IDs, order, refresh state, and the same star-based hire
-- price. Resolve a missing star with the pre-retirement mapping just once.
CREATE FUNCTION pg_temp.normalize_groom_offers(cached_offers jsonb)
RETURNS jsonb
LANGUAGE sql
STRICT
AS $$
  SELECT COALESCE(jsonb_agg(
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
            AND pg_temp.groom_offer_has_novice_experience(offer->>'experience')
            THEN 'novice'
          ELSE 'rookie'
        END
      )
    ELSE offer END ORDER BY position
  ), cached_offers)
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(cached_offers) = 'array' THEN cached_offers ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS entries(offer, position);
$$;

-- Recompute from the target row PostgreSQL rechecks after a concurrent write.
-- A separate read of the cache could restore a hired offer or undo a refresh.
UPDATE staff_marketplace_state AS state
SET offers = pg_temp.normalize_groom_offers(state.offers)
WHERE state."staffType" = 'groom'
  AND state.offers IS DISTINCT FROM pg_temp.normalize_groom_offers(state.offers);

DROP FUNCTION pg_temp.normalize_groom_offers(jsonb);
DROP FUNCTION pg_temp.groom_offer_has_novice_experience(text);

ALTER TABLE "grooms" DROP COLUMN "speciality", DROP COLUMN "skillLevel";

COMMIT;
