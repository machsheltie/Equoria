-- Equoria-m1wpx slice 2 (owner rulings 2026-12-11, Q-DESK-570..589): the monthly theme
-- records and the weekly task tables. Additive only: new tables, no change to an
-- existing table. A month that is not published has no theme row, so it starts no
-- task week (Q-DESK-588). The reward is one theme tack piece (Q-DESK-579); the claim
-- closes at the end of the following week (Q-DESK-580), stored in claimClosesAt.
-- The CHECKs below are not modeled by Prisma.

-- CreateTable
CREATE TABLE "SeasonalTheme" (
    "id" SERIAL NOT NULL,
    "monthKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "story" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeasonalTheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeasonalThemeItem" (
    "id" SERIAL NOT NULL,
    "themeId" INTEGER NOT NULL,
    "itemId" TEXT NOT NULL,

    CONSTRAINT "SeasonalThemeItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyTaskSet" (
    "id" SERIAL NOT NULL,
    "weekKey" TEXT NOT NULL,
    "themeId" INTEGER NOT NULL,
    "unlockCount" INTEGER NOT NULL,
    "baselineRule" TEXT NOT NULL,
    "rewardItemId" TEXT NOT NULL,
    "claimClosesAt" TIMESTAMP(3) NOT NULL,
    "poolVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyTaskSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyTask" (
    "id" SERIAL NOT NULL,
    "setId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "taskClass" TEXT NOT NULL,

    CONSTRAINT "WeeklyTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyTaskProgress" (
    "id" SERIAL NOT NULL,
    "taskId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyTaskProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyTaskCompletion" (
    "id" SERIAL NOT NULL,
    "setId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeeklyTaskCompletion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeeklyRewardClaim" (
    "id" TEXT NOT NULL,
    "setId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "rewardItemId" TEXT NOT NULL,
    "inventoryRecordId" TEXT NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyRewardClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SeasonalTheme_monthKey_key" ON "SeasonalTheme"("monthKey");

-- CreateIndex
CREATE UNIQUE INDEX "SeasonalTheme_id_monthKey_key" ON "SeasonalTheme"("id", "monthKey");

-- CreateIndex
CREATE UNIQUE INDEX "SeasonalThemeItem_themeId_itemId_key" ON "SeasonalThemeItem"("themeId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyTaskSet_weekKey_key" ON "WeeklyTaskSet"("weekKey");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyTask_setId_position_key" ON "WeeklyTask"("setId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyTask_setId_kind_key" ON "WeeklyTask"("setId", "kind");

-- CreateIndex
CREATE INDEX "WeeklyTaskProgress_userId_taskId_idx" ON "WeeklyTaskProgress"("userId", "taskId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyTaskProgress_taskId_userId_subjectKey_key" ON "WeeklyTaskProgress"("taskId", "userId", "subjectKey");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyTaskCompletion_setId_userId_key" ON "WeeklyTaskCompletion"("setId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeeklyRewardClaim_setId_userId_key" ON "WeeklyRewardClaim"("setId", "userId");

-- AddForeignKey
ALTER TABLE "SeasonalTheme" ADD CONSTRAINT "SeasonalTheme_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeasonalThemeItem" ADD CONSTRAINT "SeasonalThemeItem_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "SeasonalTheme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyTaskSet" ADD CONSTRAINT "WeeklyTaskSet_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "SeasonalTheme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyTask" ADD CONSTRAINT "WeeklyTask_setId_fkey" FOREIGN KEY ("setId") REFERENCES "WeeklyTaskSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyTaskProgress" ADD CONSTRAINT "WeeklyTaskProgress_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "WeeklyTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyTaskProgress" ADD CONSTRAINT "WeeklyTaskProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyTaskCompletion" ADD CONSTRAINT "WeeklyTaskCompletion_setId_fkey" FOREIGN KEY ("setId") REFERENCES "WeeklyTaskSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyTaskCompletion" ADD CONSTRAINT "WeeklyTaskCompletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyRewardClaim" ADD CONSTRAINT "WeeklyRewardClaim_setId_fkey" FOREIGN KEY ("setId") REFERENCES "WeeklyTaskSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyRewardClaim" ADD CONSTRAINT "WeeklyRewardClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- CheckConstraints (not modeled by Prisma)
ALTER TABLE "SeasonalTheme" ADD CONSTRAINT "SeasonalTheme_monthKey_check"
  CHECK ("monthKey" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "SeasonalTheme" ADD CONSTRAINT "SeasonalTheme_status_check"
  CHECK ("status" IN ('draft', 'published'));
ALTER TABLE "SeasonalTheme" ADD CONSTRAINT "SeasonalTheme_publishedAt_check"
  CHECK (("status" = 'published') = ("publishedAt" IS NOT NULL));
ALTER TABLE "WeeklyTaskSet" ADD CONSTRAINT "WeeklyTaskSet_weekKey_check"
  CHECK ("weekKey" ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
ALTER TABLE "WeeklyTaskSet" ADD CONSTRAINT "WeeklyTaskSet_unlockCount_check"
  CHECK ("unlockCount" >= 1);
ALTER TABLE "WeeklyTask" ADD CONSTRAINT "WeeklyTask_position_check"
  CHECK ("position" >= 1);
ALTER TABLE "WeeklyTask" ADD CONSTRAINT "WeeklyTask_target_check"
  CHECK ("target" >= 1);
ALTER TABLE "WeeklyTask" ADD CONSTRAINT "WeeklyTask_taskClass_check"
  CHECK ("taskClass" IN ('baseline', 'extra'));
ALTER TABLE "WeeklyTaskProgress" ADD CONSTRAINT "WeeklyTaskProgress_subjectKey_check"
  CHECK (length("subjectKey") > 0);
