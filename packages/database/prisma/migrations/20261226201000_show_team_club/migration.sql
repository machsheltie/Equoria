-- Equoria-sanaf, for Equoria-t6jpd.2: the club a team belongs to. Apart from 20261226200000 so that
-- no file locks both "shows" and "Club".

BEGIN;

-- AddForeignKey
ALTER TABLE "show_teams" ADD CONSTRAINT "show_teams_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
