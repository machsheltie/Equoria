-- Equoria-nsgsk: a club may have no president (owner ruling chat-1224-club-founding, 2026-12-24).
--
-- The owner creates every new club, and it has no members and no president until its first monthly
-- vote is won. No row changes: every club keeps the president it has. Safe while the old server
-- still answers: nothing writes an empty leaderId until the new server is up.
ALTER TABLE "Club" ALTER COLUMN "leaderId" DROP NOT NULL;
