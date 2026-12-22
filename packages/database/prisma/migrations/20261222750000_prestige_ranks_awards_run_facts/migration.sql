-- Equoria-jyf8c.2, Equoria-jyf8c.7, Equoria-o9d15, Equoria-ay5wq: the shared Prestige schema.
--
--   horse_prestige_ranks    a rank a horse reached, for good; once per horse, scope and rank.
--   horse_prestige_awards   one-time title Prestige beside the ledger; once per horse and title.
--   horse_prestige_events   who owned the horse at the run, that owner's clubs then, when the
--                           show ran, which event.
--   shows                   the Prestige event class and the event occurrence.
--
-- Additive, no backfill. Existing shows read as regular. Existing ledger rows keep null in the
-- four new columns: those facts were not saved on them and are never guessed. The server still
-- running during the deploy ignores all of it.
--
-- "runOwnerId" has no foreign key on purpose: the key's lock on the player, taken while the
-- payout holds the horse, could deadlock with a trainer hire (player first, then horse).
--
-- "runOwnerClubIds" has no default on purpose: null is "not known" and an empty list is "in no
-- club". It has no foreign key: Postgres has none for list items.
--
-- Order matters: horses, then the ledger, then shows. The horse page reads the ledger and then
-- shows in one transaction, so taking shows first could deadlock with it.
--
-- The CHECKs are not modeled by Prisma.

BEGIN;

-- CreateTable
CREATE TABLE "horse_prestige_ranks" (
    "id" SERIAL NOT NULL,
    "horseId" INTEGER NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "showType" TEXT,
    "discipline" TEXT,
    "rank" TEXT NOT NULL,
    "prestigeEventId" INTEGER,
    "prestigeTotal" INTEGER NOT NULL,
    "evidence" JSONB NOT NULL,
    "legendaryPath" TEXT,
    "rulesVersion" TEXT NOT NULL,
    "reachedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "horse_prestige_ranks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "horse_prestige_ranks_rank_check" CHECK (
      "rank" IN ('recognized', 'accomplished', 'distinguished', 'elite', 'renowned', 'legendary')
    ),
    CONSTRAINT "horse_prestige_ranks_scope_check" CHECK (
      ("scopeKey" = 'overall' AND "showType" IS NULL AND "discipline" IS NULL)
      OR (
        "showType" IS NOT NULL AND "discipline" IS NOT NULL
        AND "scopeKey" = "showType" || '/' || "discipline"
      )
    ),
    CONSTRAINT "horse_prestige_ranks_legendaryPath_check" CHECK (
      ("rank" = 'legendary') = ("legendaryPath" IS NOT NULL)
      AND (
        "legendaryPath" IS NULL
        OR "legendaryPath" IN (
          'dominantSpecialist', 'multiDisciplineGreat', 'conformationLegend', 'majorEventLegend'
        )
      )
    )
);

-- CreateTable
CREATE TABLE "horse_prestige_awards" (
    "id" SERIAL NOT NULL,
    "horseId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "awardKey" TEXT NOT NULL,
    "showType" TEXT NOT NULL,
    "discipline" TEXT NOT NULL,
    "prestigeEventId" INTEGER NOT NULL,
    "prestigeAwarded" INTEGER NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "horse_prestige_awards_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "horse_prestige_awards_kind_check" CHECK ("kind" IN ('title', 'record')),
    CONSTRAINT "horse_prestige_awards_prestigeAwarded_check" CHECK ("prestigeAwarded" > 0)
);

-- CreateIndex
CREATE INDEX "horse_prestige_ranks_prestigeEventId_idx" ON "horse_prestige_ranks"("prestigeEventId");

-- CreateIndex
CREATE UNIQUE INDEX "horse_prestige_ranks_horseId_scopeKey_rank_key" ON "horse_prestige_ranks"("horseId", "scopeKey", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "horse_prestige_awards_horseId_kind_awardKey_key" ON "horse_prestige_awards"("horseId", "kind", "awardKey");

-- CreateIndex
CREATE UNIQUE INDEX "horse_prestige_awards_prestigeEventId_kind_key" ON "horse_prestige_awards"("prestigeEventId", "kind");

-- AddForeignKey
ALTER TABLE "horse_prestige_ranks" ADD CONSTRAINT "horse_prestige_ranks_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_prestige_awards" ADD CONSTRAINT "horse_prestige_awards_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_prestige_ranks" ADD CONSTRAINT "horse_prestige_ranks_prestigeEventId_fkey" FOREIGN KEY ("prestigeEventId") REFERENCES "horse_prestige_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_prestige_awards" ADD CONSTRAINT "horse_prestige_awards_prestigeEventId_fkey" FOREIGN KEY ("prestigeEventId") REFERENCES "horse_prestige_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "horse_prestige_events"
  ADD COLUMN "runOwnerId" TEXT,
  ADD COLUMN "runOwnerClubIds" INTEGER[],
  ADD COLUMN "ranAt" TIMESTAMP(3),
  ADD COLUMN "prestigeOccurrenceKey" TEXT;

-- AlterTable
ALTER TABLE "shows"
  ADD COLUMN "prestigeEventClass" TEXT NOT NULL DEFAULT 'regular',
  ADD COLUMN "prestigeOccurrenceKey" TEXT,
  ADD CONSTRAINT "shows_prestigeEventClass_check" CHECK (
    "prestigeEventClass" IN (
      'regular', 'seasonalEvent', 'qualifier', 'championship',
      'prestigeInvitational', 'registryChampionship', 'seasonalChampionship'
    )
  ),
  ADD CONSTRAINT "shows_prestigeOccurrenceKey_check" CHECK (
    "prestigeEventClass" = 'regular'
    OR ("prestigeOccurrenceKey" IS NOT NULL AND "prestigeOccurrenceKey" ~ '[^[:space:]]')
  );

COMMIT;
