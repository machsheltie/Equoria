-- Equoria-sanaf, for Equoria-2xni0.3: a player's standing as a breeder of one breed, each step once
-- and for good (Q-DESK-765, 1022). One new, empty table; nothing uses it yet.
--
-- From now on, removing or merging a breed must also check this table: its key refuses the delete.

BEGIN;

-- CreateTable
CREATE TABLE "breeder_standings" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "breedId" INTEGER NOT NULL,
    "standing" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "reachedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "breeder_standings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "breeder_standings_standing_check" CHECK ("standing" IN ('established', 'respected', 'celebrated'))
);

-- CreateIndex
CREATE INDEX "breeder_standings_breedId_idx" ON "breeder_standings"("breedId");

-- CreateIndex
CREATE UNIQUE INDEX "breeder_standings_userId_breedId_standing_key" ON "breeder_standings"("userId", "breedId", "standing");

-- AddForeignKey
ALTER TABLE "breeder_standings" ADD CONSTRAINT "breeder_standings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "breeder_standings" ADD CONSTRAINT "breeder_standings_breedId_fkey" FOREIGN KEY ("breedId") REFERENCES "breeds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
