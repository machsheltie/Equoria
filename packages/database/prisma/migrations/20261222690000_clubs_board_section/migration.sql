-- Equoria-qpt5q (Q-DESK-909): a Clubs board on the Message Board, for recruiting.
-- A new enum value cannot be used in the transaction that adds it: keep this file to one statement.
ALTER TYPE "BoardSection" ADD VALUE IF NOT EXISTS 'clubs';
