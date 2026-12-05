-- Equoria-car5d.1: Groom.personality is authoritative. The old epigenetic
-- field is never consulted: in particular "balanced" supplies no personality.
-- Preserve valid Set A values and translate only the known legacy aliases.
-- If persisted data has any other value, abort atomically so its disposition
-- can be reviewed without changing a groom's identity or assignments.
BEGIN;

UPDATE "grooms"
   SET "personality" = CASE lower("personality")
     WHEN 'firm' THEN 'strict'
     WHEN 'calm' THEN 'gentle'
     WHEN 'methodical' THEN 'patient'
     ELSE lower("personality")
   END
 WHERE "personality" NOT IN ('gentle', 'energetic', 'patient', 'strict')
   AND lower("personality") IN ('gentle', 'energetic', 'patient', 'strict', 'firm', 'calm', 'methodical');

ALTER TABLE "grooms"
  ADD CONSTRAINT "grooms_personality_check"
  CHECK ("personality" IN ('gentle', 'energetic', 'patient', 'strict'));

-- Normalize pending offers in order without changing their IDs or economics.
-- Omit malformed or unknown offers: they are transient, unpurchased entries
-- and the regular refresh replenishes the list with valid offers.
UPDATE "staff_marketplace_state" AS state
   SET "offers" = COALESCE((
     SELECT jsonb_agg(
       CASE lower(offer ->> 'personality')
         WHEN 'firm' THEN jsonb_set(offer, '{personality}', '"strict"')
         WHEN 'calm' THEN jsonb_set(offer, '{personality}', '"gentle"')
         WHEN 'methodical' THEN jsonb_set(offer, '{personality}', '"patient"')
         ELSE jsonb_set(offer, '{personality}', to_jsonb(lower(offer ->> 'personality')))
       END
       ORDER BY position
     )
     FROM jsonb_array_elements(
       CASE WHEN jsonb_typeof(state."offers") = 'array' THEN state."offers" ELSE '[]'::jsonb END
     ) WITH ORDINALITY AS entry(offer, position)
     WHERE lower(offer ->> 'personality') IN ('gentle', 'energetic', 'patient', 'strict', 'firm', 'calm', 'methodical')
   ), '[]'::jsonb)
 WHERE state."staffType" = 'groom';

ALTER TABLE "grooms" DROP COLUMN "epigeneticInfluenceType";

COMMIT;
