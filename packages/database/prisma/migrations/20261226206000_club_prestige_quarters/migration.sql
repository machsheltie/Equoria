-- Equoria-sanaf, for Equoria-1zgbx.1: the Prestige Clubs of a quarter, each club once per quarter
-- (Q-DESK-777, 1064). One new, empty table; nothing uses it yet. The honor outlives the club.

BEGIN;

-- CreateTable
CREATE TABLE "club_prestige_quarters" (
    "id" SERIAL NOT NULL,
    "clubId" INTEGER,
    "clubName" TEXT NOT NULL,
    "quarter" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "namedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "club_prestige_quarters_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "club_prestige_quarters_quarter_check" CHECK ("quarter" ~ '^[0-9]{4}-Q[1-4]$')
);

-- CreateIndex
CREATE UNIQUE INDEX "club_prestige_quarters_clubId_quarter_key" ON "club_prestige_quarters"("clubId", "quarter");

-- CreateIndex
CREATE UNIQUE INDEX "club_prestige_quarters_id_quarter_key" ON "club_prestige_quarters"("id", "quarter");

-- AddForeignKey
ALTER TABLE "club_prestige_quarters" ADD CONSTRAINT "club_prestige_quarters_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
