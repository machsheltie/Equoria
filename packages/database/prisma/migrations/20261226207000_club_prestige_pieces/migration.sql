-- Equoria-sanaf, for Equoria-1zgbx.2: the pennants members of a Prestige Club make, one per maker
-- per quarter, whoever owns it now (Q-DESK-778, 1078, 1079). One new, empty table; nothing uses it yet.
--
-- "madeById" is null only when the maker's account is gone: a pennant someone else bought stays.
--
-- The CHECKs and the partial index (one shown pennant per owner) are not modeled by Prisma.

BEGIN;

-- CreateTable
CREATE TABLE "club_prestige_pieces" (
    "id" SERIAL NOT NULL,
    "clubPrestigeQuarterId" INTEGER NOT NULL,
    "quarter" TEXT NOT NULL,
    "madeById" TEXT,
    "ownerId" TEXT NOT NULL,
    "madeAt" TIMESTAMP(3) NOT NULL,
    "price" INTEGER,
    "listedAt" TIMESTAMP(3),
    "shown" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "club_prestige_pieces_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "club_prestige_pieces_price_check" CHECK ("price" IS NULL OR "price" > 0),
    CONSTRAINT "club_prestige_pieces_listing_check" CHECK (("price" IS NULL) = ("listedAt" IS NULL)),
    CONSTRAINT "club_prestige_pieces_shown_check" CHECK (NOT ("shown" AND "listedAt" IS NOT NULL))
);

-- CreateIndex
CREATE INDEX "club_prestige_pieces_clubPrestigeQuarterId_idx" ON "club_prestige_pieces"("clubPrestigeQuarterId");

-- CreateIndex
CREATE INDEX "club_prestige_pieces_ownerId_idx" ON "club_prestige_pieces"("ownerId");

-- CreateIndex
CREATE INDEX "club_prestige_pieces_listedAt_idx" ON "club_prestige_pieces"("listedAt");

-- CreateIndex
CREATE UNIQUE INDEX "club_prestige_pieces_madeById_quarter_key" ON "club_prestige_pieces"("madeById", "quarter");

-- CreateIndex
CREATE UNIQUE INDEX "club_prestige_pieces_one_shown_key" ON "club_prestige_pieces"("ownerId") WHERE "shown";

-- AddForeignKey
ALTER TABLE "club_prestige_pieces" ADD CONSTRAINT "club_prestige_pieces_clubPrestigeQuarterId_quarter_fkey" FOREIGN KEY ("clubPrestigeQuarterId", "quarter") REFERENCES "club_prestige_quarters"("id", "quarter") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "club_prestige_pieces" ADD CONSTRAINT "club_prestige_pieces_madeById_fkey" FOREIGN KEY ("madeById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_prestige_pieces" ADD CONSTRAINT "club_prestige_pieces_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
