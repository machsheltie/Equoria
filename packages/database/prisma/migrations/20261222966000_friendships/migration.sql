-- Equoria-0p4lt, for Equoria-korit.1: friendships and friend requests. One new, empty table;
-- nothing uses it yet.
--
-- One row per pair: the lower id is player A. COLLATE "C" compares byte by byte, as the server's
-- code does, whatever language the database sorts in.

BEGIN;

-- CreateTable
CREATE TABLE "friendships" (
    "id" SERIAL NOT NULL,
    "playerAId" TEXT NOT NULL,
    "playerBId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL,
    "friendsSince" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "friendships_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "friendships_status_check" CHECK ("status" IN ('pending', 'friends', 'declined', 'withdrawn')),
    CONSTRAINT "friendships_requestedBy_check" CHECK ("requestedById" IN ("playerAId", "playerBId")),
    CONSTRAINT "friendships_order_check" CHECK ("playerAId" COLLATE "C" < "playerBId" COLLATE "C"),
    CONSTRAINT "friendships_friendsSince_check" CHECK (("status" = 'friends') = ("friendsSince" IS NOT NULL))
);

-- CreateIndex
CREATE INDEX "friendships_playerBId_idx" ON "friendships"("playerBId");

-- CreateIndex
CREATE INDEX "friendships_requestedById_idx" ON "friendships"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "friendships_playerAId_playerBId_key" ON "friendships"("playerAId", "playerBId");

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_playerAId_fkey" FOREIGN KEY ("playerAId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_playerBId_fkey" FOREIGN KEY ("playerBId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
