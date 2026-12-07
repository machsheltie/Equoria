-- Equoria-flal (owner ruling Q-DESK-448, 2026-12-07, Option A): drop the
-- unused Facility and FacilityUpgrade tables.
--
-- Both came from 20250902053508_add_facility_management and never gained a
-- route, controller, service or screen. No game code reads or writes them.
-- Dropping facility_upgrades first, then facilities, follows their foreign
-- keys. Neither table has indexes beyond its primary key, and no enum belongs
-- to them.

BEGIN;

ALTER TABLE "facility_upgrades" DROP CONSTRAINT "facility_upgrades_facilityId_fkey";
ALTER TABLE "facilities" DROP CONSTRAINT "facilities_userId_fkey";

DROP TABLE "facility_upgrades";
DROP TABLE "facilities";

COMMIT;
