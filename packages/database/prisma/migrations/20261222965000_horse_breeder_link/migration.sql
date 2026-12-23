-- Equoria-0p4lt, for Equoria-xx1rz: the breeder's key to the player. Deleting a player keeps the
-- horses they bred.
--
-- Order matters: "User" is locked first, because a sale writes "User" before "horses".

BEGIN;

LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE;

-- AddForeignKey
ALTER TABLE "horses" ADD CONSTRAINT "horses_breederId_fkey" FOREIGN KEY ("breederId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
