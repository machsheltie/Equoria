-- Equoria-mm47a (owner ruling Q-DESK-801, 2026-12-15): only the game owner can
-- cancel a show that has not run. A cancelled show keeps its row and its
-- entries (the record of what was refunded) under a new 'cancelled' status.
--
-- ADD VALUE only appends to the enum; no existing row or default changes. The
-- new value is not used in this migration (PostgreSQL forbids using an enum
-- value in the transaction that added it).

-- AlterEnum
ALTER TYPE "ShowStatus" ADD VALUE 'cancelled';
