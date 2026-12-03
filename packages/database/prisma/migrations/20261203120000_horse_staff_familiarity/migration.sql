-- Equoria-40uae (owner ruling 2026-12-02): a horse's familiarity with each
-- groom, rider and trainer it has been assigned, one row per horse/person pair.
-- Additive only: three new tables, nothing existing is altered and no row is
-- written. A row is kept when the assignment ends, so a returning person
-- resumes the same score. Horse.bondScore (the global bond) is a separate store.
-- The rules (daily gain, starting score) live in
-- backend/modules/horses/services/staffFamiliarityRules.mjs; the bounds are
-- enforced here as CHECK constraints so no writer can store an out-of-range value.

-- CreateTable
CREATE TABLE "horse_groom_relationships" (
    "id" SERIAL NOT NULL,
    "horseId" INTEGER NOT NULL,
    "groomId" INTEGER NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "startingScore" INTEGER NOT NULL DEFAULT 0,
    "firstAssignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAssignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activeAssignmentDays" INTEGER NOT NULL DEFAULT 0,
    "lastAccruedGameDay" INTEGER,
    "lastDailyGain" INTEGER,
    "lastDailyBreakdown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "horse_groom_relationships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "horse_rider_relationships" (
    "id" SERIAL NOT NULL,
    "horseId" INTEGER NOT NULL,
    "riderId" INTEGER NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "startingScore" INTEGER NOT NULL DEFAULT 0,
    "firstAssignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAssignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activeAssignmentDays" INTEGER NOT NULL DEFAULT 0,
    "lastAccruedGameDay" INTEGER,
    "lastDailyGain" INTEGER,
    "lastDailyBreakdown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "horse_rider_relationships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "horse_trainer_relationships" (
    "id" SERIAL NOT NULL,
    "horseId" INTEGER NOT NULL,
    "trainerId" INTEGER NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "startingScore" INTEGER NOT NULL DEFAULT 0,
    "firstAssignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAssignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activeAssignmentDays" INTEGER NOT NULL DEFAULT 0,
    "lastAccruedGameDay" INTEGER,
    "lastDailyGain" INTEGER,
    "lastDailyBreakdown" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "horse_trainer_relationships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "horse_groom_relationships_groomId_idx" ON "horse_groom_relationships"("groomId");

-- CreateIndex
CREATE UNIQUE INDEX "horse_groom_relationships_horseId_groomId_key" ON "horse_groom_relationships"("horseId", "groomId");

-- CreateIndex
CREATE INDEX "horse_rider_relationships_riderId_idx" ON "horse_rider_relationships"("riderId");

-- CreateIndex
CREATE UNIQUE INDEX "horse_rider_relationships_horseId_riderId_key" ON "horse_rider_relationships"("horseId", "riderId");

-- CreateIndex
CREATE INDEX "horse_trainer_relationships_trainerId_idx" ON "horse_trainer_relationships"("trainerId");

-- CreateIndex
CREATE UNIQUE INDEX "horse_trainer_relationships_horseId_trainerId_key" ON "horse_trainer_relationships"("horseId", "trainerId");

-- AddForeignKey
ALTER TABLE "horse_groom_relationships" ADD CONSTRAINT "horse_groom_relationships_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_groom_relationships" ADD CONSTRAINT "horse_groom_relationships_groomId_fkey" FOREIGN KEY ("groomId") REFERENCES "grooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_rider_relationships" ADD CONSTRAINT "horse_rider_relationships_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_rider_relationships" ADD CONSTRAINT "horse_rider_relationships_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "riders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_trainer_relationships" ADD CONSTRAINT "horse_trainer_relationships_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_trainer_relationships" ADD CONSTRAINT "horse_trainer_relationships_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "trainers"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Bounds: score and startingScore 0..100, one day's gain 0..5, days never negative.
ALTER TABLE "horse_groom_relationships"
  ADD CONSTRAINT "horse_groom_relationships_score_range" CHECK ("score" BETWEEN 0 AND 100),
  ADD CONSTRAINT "horse_groom_relationships_startingScore_range" CHECK ("startingScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "horse_groom_relationships_activeAssignmentDays_range" CHECK ("activeAssignmentDays" >= 0),
  ADD CONSTRAINT "horse_groom_relationships_lastDailyGain_range" CHECK ("lastDailyGain" IS NULL OR "lastDailyGain" BETWEEN 0 AND 5);

ALTER TABLE "horse_rider_relationships"
  ADD CONSTRAINT "horse_rider_relationships_score_range" CHECK ("score" BETWEEN 0 AND 100),
  ADD CONSTRAINT "horse_rider_relationships_startingScore_range" CHECK ("startingScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "horse_rider_relationships_activeAssignmentDays_range" CHECK ("activeAssignmentDays" >= 0),
  ADD CONSTRAINT "horse_rider_relationships_lastDailyGain_range" CHECK ("lastDailyGain" IS NULL OR "lastDailyGain" BETWEEN 0 AND 5);

ALTER TABLE "horse_trainer_relationships"
  ADD CONSTRAINT "horse_trainer_relationships_score_range" CHECK ("score" BETWEEN 0 AND 100),
  ADD CONSTRAINT "horse_trainer_relationships_startingScore_range" CHECK ("startingScore" BETWEEN 0 AND 100),
  ADD CONSTRAINT "horse_trainer_relationships_activeAssignmentDays_range" CHECK ("activeAssignmentDays" >= 0),
  ADD CONSTRAINT "horse_trainer_relationships_lastDailyGain_range" CHECK ("lastDailyGain" IS NULL OR "lastDailyGain" BETWEEN 0 AND 5);
