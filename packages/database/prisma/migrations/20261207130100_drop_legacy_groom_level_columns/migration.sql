BEGIN;

-- Keep the groom table lock independent of the marketplace cache rewrite.
ALTER TABLE "grooms" DROP COLUMN "speciality", DROP COLUMN "skillLevel";

COMMIT;
