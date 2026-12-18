-- Equoria-c72yq (owner ruling Q-DESK-858 A): the birth card of a new foal shows once
-- per foal per owner. horse_birth_card_seen holds one row per (player, foal) the card
-- has been shown to; removed with the player or the horse.

-- CreateTable
CREATE TABLE "horse_birth_card_seen" (
    "userId" TEXT NOT NULL,
    "horseId" INTEGER NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "horse_birth_card_seen_pkey" PRIMARY KEY ("userId","horseId")
);

-- CreateIndex
CREATE INDEX "horse_birth_card_seen_horseId_idx" ON "horse_birth_card_seen"("horseId");

-- AddForeignKey
ALTER TABLE "horse_birth_card_seen" ADD CONSTRAINT "horse_birth_card_seen_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horse_birth_card_seen" ADD CONSTRAINT "horse_birth_card_seen_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
