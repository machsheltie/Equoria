-- readersRemovedIn: e53b71225
--
-- Owner ruling 2026-12-04 (Q-3H-2, "drop it cleanly"; Equoria-2o4x, phase 2 = Equoria-qey6y): the
-- standalone Stable record and Horse.stableId are retired. A player's stable is the set of horses
-- whose "userId" is theirs; nothing ever read or wrote the stables table beyond the seed.
--
--   horses."stableId"                 INTEGER NULL, foreign key horses_stableId_fkey -> stables(id)
--   idx_horses_ownerid_stableid       index on ("userId", "stableId")
--   horses_stableId_idx               index on ("stableId")
--   stables                           (id, name, location), primary key stables_pkey
--
-- Deploy order (docs/migration-deploy-checklist.md, two deploys): deploy 1 (e53b71225,
-- Equoria-2o4x) took the Stable model and Horse.stableId out of schema.prisma, code, seed and
-- tests, so the server names neither in any SELECT, RETURNING, INSERT or JOIN, and it is on
-- master and live. This migration is deploy 2 and ships alone.
--
-- Order: the two indexes first, then the foreign key, then the column, then the table. Dropping
-- the column would drop the indexes and the foreign key with it; they are named so the intent and
-- the order are explicit. "stables" is referenced by no other table, and nothing else depends on
-- horses."stableId". Only the retired metadata is lost: every horse row keeps its id, "userId"
-- owner and all other columns, and every table that references horses is untouched.

DROP INDEX IF EXISTS "idx_horses_ownerid_stableid";
DROP INDEX IF EXISTS "horses_stableId_idx";

ALTER TABLE "horses" DROP CONSTRAINT IF EXISTS "horses_stableId_fkey";
ALTER TABLE "horses" DROP COLUMN IF EXISTS "stableId";

DROP TABLE IF EXISTS "stables";
