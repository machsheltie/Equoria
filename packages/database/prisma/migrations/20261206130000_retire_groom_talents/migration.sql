-- Equoria-car5d.2 (Q-3A): retire groom talent selections and the old bonus-trait map.
-- Groom legacy logs and retirement schedules are independent and remain in place.
BEGIN;

DROP TABLE "groom_talent_selections";
ALTER TABLE "grooms" DROP COLUMN "bonusTraitMap";

COMMIT;
