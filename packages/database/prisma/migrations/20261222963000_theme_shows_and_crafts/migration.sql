-- Equoria-0p4lt, for Equoria-4m2ca.3: the crafts and the shows a month's theme plans. Two new,
-- empty tables; nothing uses them yet.
--
-- Order matters: the key to "shows" first, then the keys to "SeasonalTheme". The job that opens a
-- month's Parades locks the theme, adds shows and then updates the theme, so taking the theme
-- first could deadlock with it.
--
-- The winner's columns have no foreign key on purpose: the record outlives the player and the horse.

BEGIN;

-- CreateTable
CREATE TABLE "SeasonalCraft" (
    "id" SERIAL NOT NULL,
    "themeId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT NOT NULL,

    CONSTRAINT "SeasonalCraft_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SeasonalCraft_dates_check" CHECK (
      "startsOn" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND "endsOn" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    ),
    CONSTRAINT "SeasonalCraft_order_check" CHECK ("endsOn" >= "startsOn")
);

-- CreateTable
CREATE TABLE "SeasonalThemeShow" (
    "id" SERIAL NOT NULL,
    "themeId" INTEGER NOT NULL,
    "openingDay" INTEGER NOT NULL,
    "showType" TEXT NOT NULL,
    "discipline" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 1,
    "levelMin" INTEGER NOT NULL,
    "levelMax" INTEGER NOT NULL,
    "entryFee" INTEGER NOT NULL,
    "prizeItemId" TEXT,
    "showId" INTEGER,
    "winnerUserId" TEXT,
    "winnerHorseId" INTEGER,
    "winnerHorseName" TEXT,
    "prizeGivenAt" TIMESTAMP(3),
    "tokenGivenAt" TIMESTAMP(3),

    CONSTRAINT "SeasonalThemeShow_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SeasonalThemeShow_openingDay_check" CHECK ("openingDay" IN (1, 15)),
    CONSTRAINT "SeasonalThemeShow_showType_check" CHECK ("showType" IN ('ridden', 'conformation', 'parade', 'team')),
    CONSTRAINT "SeasonalThemeShow_position_check" CHECK ("position" >= 1),
    CONSTRAINT "SeasonalThemeShow_levels_check" CHECK ("levelMin" <= "levelMax"),
    CONSTRAINT "SeasonalThemeShow_entryFee_check" CHECK ("entryFee" BETWEEN 0 AND 100000),
    CONSTRAINT "SeasonalThemeShow_prizeGivenAt_check" CHECK (
      "prizeGivenAt" IS NULL OR ("winnerUserId" IS NOT NULL AND "prizeItemId" IS NOT NULL)
    ),
    CONSTRAINT "SeasonalThemeShow_tokenGivenAt_check" CHECK ("tokenGivenAt" IS NULL OR "winnerUserId" IS NOT NULL)
);

-- CreateIndex
CREATE INDEX "SeasonalCraft_themeId_idx" ON "SeasonalCraft"("themeId");

-- CreateIndex
CREATE UNIQUE INDEX "SeasonalThemeShow_showId_key" ON "SeasonalThemeShow"("showId");

-- CreateIndex
CREATE UNIQUE INDEX "SeasonalThemeShow_slot_key" ON "SeasonalThemeShow"("themeId", "openingDay", "showType", "discipline", "levelMin", "position");

-- AddForeignKey
ALTER TABLE "SeasonalThemeShow" ADD CONSTRAINT "SeasonalThemeShow_showId_fkey" FOREIGN KEY ("showId") REFERENCES "shows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeasonalThemeShow" ADD CONSTRAINT "SeasonalThemeShow_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "SeasonalTheme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeasonalCraft" ADD CONSTRAINT "SeasonalCraft_themeId_fkey" FOREIGN KEY ("themeId") REFERENCES "SeasonalTheme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
