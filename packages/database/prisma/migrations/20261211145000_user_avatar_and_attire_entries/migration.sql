-- Equoria-e31ko.1: starter avatar storage. Additive only: one nullable column and one new table.
-- No backfill (no avatar and no attire is owned anywhere today).

-- AlterTable
ALTER TABLE "User" ADD COLUMN "avatar" JSONB;

-- CreateTable
CREATE TABLE "attire_entries" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "originRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attire_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "attire_entries_userId_idx" ON "attire_entries"("userId");

-- AddForeignKey
ALTER TABLE "attire_entries" ADD CONSTRAINT "attire_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
