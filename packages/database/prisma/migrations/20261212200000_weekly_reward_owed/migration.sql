-- Equoria-m1wpx slice 4 (owner ruling Q-DESK-581 A): the weekly reward owed to a player for a
-- week an outage covered completely. Additive only: one new table and one nullable column on
-- WeeklyRewardClaim. The time-back apply writes the rows and its undo removes the unclaimed
-- ones; a claimed owed row is referenced by its claim (RESTRICT), so the database refuses to
-- delete it. No existing row changes.

-- AlterTable
ALTER TABLE "WeeklyRewardClaim" ADD COLUMN "owedRewardId" INTEGER;

-- CreateTable
CREATE TABLE "WeeklyRewardOwed" (
    "id" SERIAL NOT NULL,
    "setId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "timeBackId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyRewardOwed_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WeeklyRewardOwed_timeBackId_idx" ON "WeeklyRewardOwed"("timeBackId");

-- CreateIndex
CREATE INDEX "WeeklyRewardOwed_userId_idx" ON "WeeklyRewardOwed"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyRewardOwed_setId_userId_key" ON "WeeklyRewardOwed"("setId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyRewardClaim_owedRewardId_key" ON "WeeklyRewardClaim"("owedRewardId");

-- AddForeignKey
ALTER TABLE "WeeklyRewardClaim" ADD CONSTRAINT "WeeklyRewardClaim_owedRewardId_fkey" FOREIGN KEY ("owedRewardId") REFERENCES "WeeklyRewardOwed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyRewardOwed" ADD CONSTRAINT "WeeklyRewardOwed_setId_fkey" FOREIGN KEY ("setId") REFERENCES "WeeklyTaskSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyRewardOwed" ADD CONSTRAINT "WeeklyRewardOwed_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyRewardOwed" ADD CONSTRAINT "WeeklyRewardOwed_timeBackId_fkey" FOREIGN KEY ("timeBackId") REFERENCES "time_backs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
