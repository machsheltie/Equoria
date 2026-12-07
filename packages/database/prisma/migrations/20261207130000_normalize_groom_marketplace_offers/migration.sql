BEGIN;

-- Phase 1 quotes legacy Novices using Number(experience) >= 3. Preserve
-- that threshold for cached JSON numbers and numeric strings.
CREATE FUNCTION pg_temp.groom_offer_has_novice_experience(experience jsonb)
RETURNS boolean
LANGUAGE plpgsql
STRICT
AS $$
DECLARE
  trimmed text;
  mantissa text;
  exponent text;
  integer_digits integer;
  leading_zeroes integer;
BEGIN
  -- A one-element array coerces through that element. Other arrays, objects,
  -- booleans, and null cannot meet the threshold.
  WHILE jsonb_typeof(experience) = 'array' LOOP
    IF jsonb_array_length(experience) <> 1 THEN
      RETURN false;
    END IF;
    experience := experience->0;
  END LOOP;
  IF jsonb_typeof(experience) NOT IN ('number', 'string') THEN
    RETURN false;
  END IF;
  trimmed := btrim(experience #>> '{}',
    U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');

  IF trimmed IN ('Infinity', '+Infinity') THEN
    RETURN true;
  ELSIF trimmed ~ '^0[xX][0-9a-fA-F]+$' THEN
    RETURN ltrim(substr(trimmed, 3), '0') NOT IN ('', '1', '2');
  ELSIF trimmed ~ '^0[oO][0-7]+$' THEN
    RETURN ltrim(substr(trimmed, 3), '0') NOT IN ('', '1', '2');
  ELSIF trimmed ~ '^0[bB][01]+$' THEN
    RETURN ltrim(substr(trimmed, 3), '0') NOT IN ('', '1', '10');
  END IF;

  IF trimmed !~ '^[+]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' THEN
    RETURN false;
  END IF;
  RETURN trimmed::double precision >= 3;
EXCEPTION WHEN numeric_value_out_of_range THEN
  -- PostgreSQL throws on float overflow and underflow. At an out-of-range
  -- magnitude the adjusted decimal exponent's sign distinguishes the two.
  mantissa := ltrim(split_part(lower(trimmed), 'e', 1), '+');
  exponent := split_part(lower(trimmed), 'e', 2);
  integer_digits := length(split_part(mantissa, '.', 1));
  mantissa := replace(mantissa, '.', '');
  leading_zeroes := length(mantissa) - length(ltrim(mantissa, '0'));
  IF leading_zeroes = length(mantissa) THEN
    RETURN false;
  END IF;
  -- Beyond nine significant digits the exponent dominates any text length.
  IF length(ltrim(ltrim(exponent, '+-'), '0')) > 9 THEN
    RETURN left(exponent, 1) <> '-';
  END IF;
  RETURN COALESCE(NULLIF(exponent, '')::integer, 0)::bigint + integer_digits - leading_zeroes > 0;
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
            AND pg_temp.groom_offer_has_novice_experience(offer->'experience')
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
DROP FUNCTION pg_temp.groom_offer_has_novice_experience(jsonb);

COMMIT;
