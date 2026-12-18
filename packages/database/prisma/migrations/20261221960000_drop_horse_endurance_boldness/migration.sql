-- readersRemovedIn: 696fdb84593f1f73e78715e4580fd7e633ff32b4
-- Equoria-3z7ew, deploy 2 of the ten-stat cutover (owner ruling 2026-12-08, CHAT-1208-TEN-STAT).
-- A horse has ten stats; the numeric endurance and boldness stats are retired (Endurance stays a
-- discipline, Bold a temperament). Equoria-10u77.2 and 3z7ew phase A removed every reader and writer,
-- so no app statement names either column. The stored values were exported to the vault before this
-- drop; no retained table.

BEGIN;

ALTER TABLE "horses" DROP COLUMN IF EXISTS "endurance";
ALTER TABLE "horses" DROP COLUMN IF EXISTS "boldness";

COMMIT;
