-- Equoria-0p4lt, for Equoria-m2jpv.1: the horse a Sales Board thread is about, null for every
-- thread there is. Deleting the horse keeps the thread.
--
-- Order matters: the thread table first, then the key to "horses". No game action writes a horse
-- and then a thread in one transaction.

BEGIN;

-- AlterTable
ALTER TABLE "ForumThread" ADD COLUMN "horseId" INTEGER;

-- CreateIndex
CREATE INDEX "ForumThread_horseId_idx" ON "ForumThread"("horseId");

-- AddForeignKey
ALTER TABLE "ForumThread" ADD CONSTRAINT "ForumThread_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "horses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
