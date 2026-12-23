-- Equoria-0p4lt, for Equoria-li9s4.1, Equoria-hoawb.1 and Equoria-1q1bz.1: the Premium Token
-- ledger, a player's Premium membership and their premium job. Three new, empty tables; nothing
-- uses them yet.
--
-- The token ledger's keys refuse a second payment for one action, a second take-back of one
-- entry and a player's entry number used twice.

BEGIN;

-- CreateTable
CREATE TABLE "PremiumTokenEntry" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "entryNumber" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "change" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "operationKey" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "takesBackEntryId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PremiumTokenEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PremiumTokenEntry_change_check" CHECK (
      ("type" = 'grant' AND "change" > 0)
      OR ("type" = 'spend' AND "change" < 0)
      OR ("type" = 'takeBack' AND "change" <= 0)
    ),
    CONSTRAINT "PremiumTokenEntry_balance_check" CHECK ("balanceAfter" >= 0 AND "balanceAfter" >= "change"),
    CONSTRAINT "PremiumTokenEntry_number_check" CHECK ("entryNumber" >= 1 AND ("entryNumber" > 1 OR "balanceAfter" = "change")),
    CONSTRAINT "PremiumTokenEntry_takeBack_check" CHECK (("type" = 'takeBack') = ("takesBackEntryId" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "premium_memberships" (
    "userId" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "monthsGiven" INTEGER NOT NULL,
    "tokenPaymentsMade" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "premium_memberships_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "premium_memberships_level_check" CHECK ("level" BETWEEN 1 AND 3),
    CONSTRAINT "premium_memberships_ends_check" CHECK ("endsAt" >= "startsAt"),
    CONSTRAINT "premium_memberships_counts_check" CHECK ("monthsGiven" >= 1 AND "tokenPaymentsMade" >= 0)
);

-- CreateTable
CREATE TABLE "player_jobs" (
    "userId" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "pickedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_jobs_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PremiumTokenEntry_takesBackEntryId_key" ON "PremiumTokenEntry"("takesBackEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "PremiumTokenEntry_userId_entryNumber_key" ON "PremiumTokenEntry"("userId", "entryNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PremiumTokenEntry_userId_operationKey_key" ON "PremiumTokenEntry"("userId", "operationKey");

-- CreateIndex
CREATE INDEX "premium_memberships_endsAt_idx" ON "premium_memberships"("endsAt");

-- CreateIndex
CREATE INDEX "player_jobs_job_idx" ON "player_jobs"("job");

-- AddForeignKey
ALTER TABLE "PremiumTokenEntry" ADD CONSTRAINT "PremiumTokenEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PremiumTokenEntry" ADD CONSTRAINT "PremiumTokenEntry_takesBackEntryId_fkey" FOREIGN KEY ("takesBackEntryId") REFERENCES "PremiumTokenEntry"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "premium_memberships" ADD CONSTRAINT "premium_memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_jobs" ADD CONSTRAINT "player_jobs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
