-- Equoria-sanaf, for Equoria-2xni0.3: the breed of a Registry Championship (Q-DESK-1082). One empty
-- column. No show is a Registry Championship yet, so every existing show passes the CHECK.
--
-- The CHECK: a Registry Championship always has a breed and no other show has one. The partial
-- index: one Registry Championship per occurrence key, a cancelled one included. Neither is modeled
-- by Prisma.
--
-- No index on "registryBreedId": there are few such shows, and their occurrence key names the breed.
--
-- The key comes last, so "shows" is locked before "breeds". From now on, removing or merging a breed
-- must also check this column: the key refuses the delete.

BEGIN;

-- AlterTable
ALTER TABLE "shows"
  ADD COLUMN "registryBreedId" INTEGER,
  ADD CONSTRAINT "shows_registryBreedId_check" CHECK (
    ("prestigeEventClass" = 'registryChampionship') = ("registryBreedId" IS NOT NULL)
  );

-- CreateIndex
CREATE UNIQUE INDEX "shows_registry_championship_once_key" ON "shows"("prestigeOccurrenceKey")
  WHERE "prestigeEventClass" = 'registryChampionship';

-- AddForeignKey
ALTER TABLE "shows" ADD CONSTRAINT "shows_registryBreedId_fkey" FOREIGN KEY ("registryBreedId") REFERENCES "breeds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
