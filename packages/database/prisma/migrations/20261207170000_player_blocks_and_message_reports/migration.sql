-- Equoria-10fyr (owner ruling BF-09B-10, 2026-12-04): players block or mute other
-- players, and report direct messages into the existing q382 report queue.
--
--   player_blocks          one row per (blocker, blocked) pair; kind: block | mute.
--                          Mute hides the other player's forum threads and posts
--                          from the blocker only. Block does that too, and withholds
--                          the other player's new direct messages. Never oneself.
--   DirectMessage          withheldFromRecipient: the message was sent while the
--                          recipient had blocked the sender. The sender sees it as
--                          sent; the recipient never receives it.
--   forum_reports          now names a post OR a direct message (exactly one). The
--                          reasons, statuses and the steward queue are unchanged.
--
-- Additive: one new table, one new column with a default, one new nullable
-- column, and postId relaxed to nullable. Every existing report keeps its postId,
-- so the new check constraint holds for every existing row; no backfill. Old code
-- keeps working (it never writes messageId and always writes postId).
-- Rollback: drop player_blocks, delete message reports (messageId IS NOT NULL),
-- drop the new constraint, index and columns, and restore postId NOT NULL.
--
-- PRISMA NOTE: "forum_reports_open_messageId_reporterId_key" is a PARTIAL unique
-- index (one OPEN report per player per message), like the post one in
-- 20261118200000_forum_word_lists_and_reports. Prisma cannot express it, so it
-- lives only here; a later `prisma migrate dev` may propose dropping it: edit that
-- DROP out. The check constraints are likewise outside Prisma's model.

-- AlterTable
ALTER TABLE "forum_reports" ADD COLUMN     "messageId" INTEGER,
ALTER COLUMN "postId" DROP NOT NULL;

-- A report is about exactly one thing: a forum post or a direct message.
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_one_target_check"
  CHECK (num_nonnulls("postId", "messageId") = 1);

-- AlterTable
ALTER TABLE "DirectMessage" ADD COLUMN     "withheldFromRecipient" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "player_blocks" (
    "id" SERIAL NOT NULL,
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_blocks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "player_blocks_kind_check" CHECK ("kind" IN ('block', 'mute')),
    CONSTRAINT "player_blocks_not_self_check" CHECK ("blockerId" <> "blockedId")
);

-- CreateIndex
CREATE INDEX "player_blocks_blockedId_idx" ON "player_blocks"("blockedId");

-- CreateIndex
CREATE UNIQUE INDEX "player_blocks_blockerId_blockedId_key" ON "player_blocks"("blockerId", "blockedId");

-- CreateIndex
CREATE INDEX "forum_reports_messageId_idx" ON "forum_reports"("messageId");

-- One open report per player per message; decided reports are history.
CREATE UNIQUE INDEX "forum_reports_open_messageId_reporterId_key"
  ON "forum_reports" ("messageId", "reporterId")
  WHERE "status" = 'open' AND "messageId" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "DirectMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_blocks" ADD CONSTRAINT "player_blocks_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_blocks" ADD CONSTRAINT "player_blocks_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
